const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne, remove } = require('../../utils/pg');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const Tesseract = require('tesseract.js');
const {
  NOTIFICATION_TYPES,
  SEVERITY,
  notifyTierAudience,
} = require('../../utils/notificationHelper');
const {
  resolvePerUnitConversion,
  buildPerUnitConversionFields,
} = require('../../utils/skuUomHelper');
const { poHasBranchAllocations } = require('../../utils/poBranchAllocation');
const {
  resolveLineDiscount,
  calcLinePricingWithDiscount,
  lineDiscountDbFields,
} = require('../../utils/lineDiscountPricing');

const PO_TIER6_ITEM_SKU = `
  CASE WHEN sk.id IS NOT NULL THEN json_build_object(
    'id', sk.id, 'code', sk.code, 'name', sk.name, 'tax_rate', sk.tax_rate, 'discount_percent', sk.discount_percent
  ) END`;

const PO_TIER6_ITEM_SKU_DETAIL = `
  CASE WHEN sk.id IS NOT NULL THEN json_build_object(
    'id', sk.id, 'code', sk.code, 'name', sk.name, 'brand', sk.brand, 'category', sk.category,
    'tax_rate', sk.tax_rate, 'discount_percent', sk.discount_percent
  ) END`;

const PO_TIER6_LIST_SELECT = `
  po.*,
  CASE WHEN v.id IS NOT NULL THEN json_build_object('id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone) END AS vendor,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty, 'qty_branch_allocated', pi.qty_branch_allocated,
      'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost, 'discount_percent', pi.discount_percent,
      'discount_type', pi.discount_type, 'discount_value', pi.discount_value,
      'sku', ${PO_TIER6_ITEM_SKU}
    ) ORDER BY pi.id)
    FROM po_items pi
    LEFT JOIN skus sk ON sk.id = pi.sku_id
    WHERE pi.po_id = po.id),
    '[]'::json
  ) AS items`;

const PO_TIER6_DETAIL_SELECT = `
  po.*,
  CASE WHEN v.id IS NOT NULL THEN json_build_object(
    'id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone, 'address_json', v.address_json
  ) END AS vendor,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty, 'qty_branch_allocated', pi.qty_branch_allocated,
      'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost, 'discount_percent', pi.discount_percent,
      'discount_type', pi.discount_type, 'discount_value', pi.discount_value,
      'sku', ${PO_TIER6_ITEM_SKU_DETAIL}
    ) ORDER BY pi.id)
    FROM po_items pi
    LEFT JOIN skus sk ON sk.id = pi.sku_id
    WHERE pi.po_id = po.id),
    '[]'::json
  ) AS items,
  COALESCE(
    (SELECT json_agg(json_build_object('id', gr.id, 'received_at', gr.received_at, 'meta', gr.meta) ORDER BY gr.received_at DESC)
     FROM goods_receipts gr WHERE gr.po_id = po.id),
    '[]'::json
  ) AS goods_receipts`;

function resolveLineTaxRate(item, skuTaxRates, isCashPayment) {
  if (isCashPayment) return 0;
  if (item.tax_rate !== undefined && item.tax_rate !== null && item.tax_rate !== '') {
    return parseFloat(item.tax_rate) || 0;
  }
  return skuTaxRates[item.sku_id] ?? 0;
}

function parseGeminiJson(text) {
  if (!text || typeof text !== 'string') return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = (fenced ? fenced[1] : text).trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  return JSON.parse(raw.slice(start, end + 1));
}

function normalizeExtractedPurchaseOrder(value) {
  const src = value && typeof value === 'object' ? value : {};
  const items = Array.isArray(src.items) ? src.items : [];
  return {
    vendor_name: src.vendor_name || src.vendor || '',
    vendor_email: src.vendor_email || '',
    bill_number: src.bill_number || src.invoice_number || '',
    bill_date: src.bill_date || src.invoice_date || '',
    expected_date: src.expected_date || '',
    notes: src.notes || '',
    subtotal: Number(src.subtotal || 0) || 0,
    tax_amount: Number(src.tax_amount || src.tax || 0) || 0,
    total_amount: Number(src.total_amount || src.total || 0) || 0,
    items: items.map((item) => ({
      sku_code: item.sku_code || item.code || '',
      sku_name: item.sku_name || item.item_name || item.name || item.description || '',
      description: item.description || item.item_name || item.name || '',
      qty: Number(item.qty ?? item.quantity ?? 0) || 0,
      unit_cost: Number(item.unit_cost ?? item.unit_price ?? item.price ?? 0) || 0,
      line_total: Number(item.line_total ?? item.total ?? 0) || 0,
      tax_rate: item.tax_rate !== undefined && item.tax_rate !== null ? String(item.tax_rate) : '',
      tax_amount: Number(item.tax_amount ?? 0) || 0,
    })).filter((item) => item.sku_code || item.sku_name || item.description),
  };
}

function cleanSkuCode(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw.replace(/\s+/g, '_').slice(0, 80);
}

async function resolvePoItemSkus(companyId, items) {
  const resolvedItems = [];
  for (const item of items || []) {
    if (item.sku_id) {
      resolvedItems.push(item);
      continue;
    }

    const rawExtractedCode = cleanSkuCode(item.extracted_sku_code || item.sku_code || item.code);
    const extractedName = String(
      item.extracted_sku_name ||
      item.sku_name ||
      item.name ||
      item.description ||
      rawExtractedCode ||
      'Extracted SKU'
    ).trim();
    const extractedCode = rawExtractedCode || cleanSkuCode(extractedName) || `EXT_${Date.now()}`;

    if (!extractedCode && !extractedName) {
      resolvedItems.push(item);
      continue;
    }

    let sku = null;
    if (extractedCode) {
      const { data: existingSku, error: existingErr } = await queryMaybeOne(
        `SELECT id, code, tax_rate, volume_per_unit, weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
         FROM skus WHERE company_id = $1 AND code = $2`,
        [companyId, extractedCode]
      );
      if (existingErr) throw existingErr;
      sku = existingSku;
    }

    if (!sku) {
      const { data: newSku, error: insertErr } = await insert('skus', {
          company_id: companyId,
          code: extractedCode || null,
          name: extractedName || extractedCode,
          category: 'other',
          description: item.extracted_sku_description || item.description || null,
          cost: parseFloat(item.unit_cost) || 0,
          tax_rate: item.tax_rate !== undefined && item.tax_rate !== null && item.tax_rate !== ''
            ? parseFloat(item.tax_rate) || 0
            : 0,
          attributes: { source: 'po_document_extraction' },
          consumption: 'absolute',
          is_priority_item: false,
        });
      if (insertErr) throw insertErr;
      sku = newSku;
    }

    resolvedItems.push({ ...item, sku_id: sku.id });
  }
  return resolvedItems;
}

// @desc    Extract purchase order draft data from uploaded vendor bill / image
// @route   POST /api/tier6/purchase-orders/extract
// @access  Tier 6 (Store Owner)
exports.extractPurchaseOrderFromFile = async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'Please upload a PDF or image file' });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return res.status(500).json({ success: false, message: 'Gemini extraction is not configured' });
    }

    const isImage = /^image\//i.test(file.mimetype || '');
    const isPdf = file.mimetype === 'application/pdf';
    if (!isImage && !isPdf) {
      return res.status(400).json({ success: false, message: 'Only image and PDF files are supported' });
    }

    const buildPrompt = (ocrText = '') => `
Extract a warehouse purchase order draft from this vendor bill, invoice, quote, or receipt.
Return ONLY valid JSON. Do not include markdown.

Use this exact shape:
{
  "vendor_name": "",
  "vendor_email": "",
  "bill_number": "",
  "bill_date": "YYYY-MM-DD or empty",
  "expected_date": "YYYY-MM-DD or empty",
  "notes": "",
  "subtotal": 0,
  "tax_amount": 0,
  "total_amount": 0,
  "items": [
    {
      "sku_code": "",
      "sku_name": "",
      "description": "",
      "qty": 0,
      "unit_cost": 0,
      "line_total": 0,
      "tax_rate": "",
      "tax_amount": 0
    }
  ]
}

Rules:
- Prefer SKU/product codes when visible.
- Quantity must be numeric.
- Unit cost is per item before tax when possible.
- If tax percentage is visible, set tax_rate as a number-like string.
- If a field is not visible, use an empty string or 0.
- Keep all line items; do not summarize multiple rows into one.
${ocrText ? `\nTesseract OCR text from the image:\n${ocrText.slice(0, 12000)}` : ''}
`;

    const genAI = new GoogleGenerativeAI(geminiKey);
    const model = genAI.getGenerativeModel({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    });

    const generateWithGemini = async (ocrText = '') => {
      const result = await model.generateContent([
        { text: buildPrompt(ocrText) },
        {
          inlineData: {
            mimeType: file.mimetype,
            data: file.buffer.toString('base64'),
          },
        },
      ]);
      const text = result?.response?.text?.() || '';
      return parseGeminiJson(text);
    };

    let ocrUsed = false;
    let ocrConfidence = null;
    let parsed = await generateWithGemini();

    // Tesseract is much slower than Gemini vision. Use it only as an image fallback.
    if (!parsed && isImage) {
      try {
        const ocr = await Tesseract.recognize(file.buffer, 'eng');
        ocrUsed = true;
        ocrConfidence = ocr?.data?.confidence ?? null;
        parsed = await generateWithGemini(ocr?.data?.text || '');
      } catch (ocrErr) {
        console.warn('Tesseract OCR fallback failed:', ocrErr.message);
      }
    }

    if (!parsed) {
      return res.status(422).json({
        success: false,
        message: 'Could not extract structured purchase order details from this file',
      });
    }

    res.json({
      success: true,
      extracted: normalizeExtractedPurchaseOrder(parsed),
      meta: {
        file_name: file.originalname,
        mime_type: file.mimetype,
        ocr_used: ocrUsed,
        ocr_confidence: ocrConfidence,
      },
    });
  } catch (error) {
    console.error('Error extracting purchase order from file:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to extract purchase order details',
      error: error.message,
    });
  }
};

function resolveLineDiscountPercent(item, skuDiscountMap) {
  return resolveLineDiscount(item, skuDiscountMap).value;
}

/** Same pricing model as warehouse/internal orders: tax on amount after line discount. */
function calcPoLinePricing(qty, unitCost, discountType, discountValue, taxRatePct, isCashPayment) {
  return calcLinePricingWithDiscount({
    qty,
    unitCost,
    discountType,
    discountValue,
    taxRatePct,
    isCashPayment,
  });
}

function processPoItemsWithDiscount(items, skuTaxRates, skuDiscountMap, skuUomMap, isCashPayment) {
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  const processedItems = [];

  for (const item of items) {
    const qty = parseFloat(item.qty);
    const unitCost = parseFloat(item.unit_cost) || 0;
    const taxRate = resolveLineTaxRate(item, skuTaxRates, isCashPayment);
    const { type: discountType, value: discountValue } = resolveLineDiscount(item, skuDiscountMap);
    const pricing = calcPoLinePricing(qty, unitCost, discountType, discountValue, taxRate, isCashPayment);
    const discountFields = lineDiscountDbFields(
      { sku_id: item.sku_id, discount_type: discountType, discount_value: discountValue },
      skuDiscountMap
    );

    subtotal += pricing.lineBefore;
    totalDiscount += pricing.discountAmt;
    totalTax += pricing.taxAmt;

    const skuRow = skuUomMap[item.sku_id];
    const perUnitResolved = skuRow ? resolvePerUnitConversion(skuRow, item) : null;

    processedItems.push({
      sku_id: item.sku_id,
      qty,
      unit_cost: unitCost,
      total_cost: Math.round(pricing.lineAfterDiscount * 100) / 100,
      ...discountFields,
      ...buildPerUnitConversionFields(perUnitResolved),
    });
  }

  const afterDiscount = Math.round((subtotal - totalDiscount) * 100) / 100;
  const grandTotal = Math.round((afterDiscount + totalTax) * 100) / 100;

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    tax: Math.round(totalTax * 100) / 100,
    discount_amount: Math.round(totalDiscount * 100) / 100,
    total: grandTotal,
    grand_total: grandTotal,
    processedItems,
  };
}

function isMissingPoColumnError(error, columnName) {
  if (!error) return false;
  const msg = String(error.message || '');
  if (error.code === '42703' || error.code === 'PGRST204') {
    return msg.includes(columnName);
  }
  return false;
}

/** Attach discount/grand totals when the DB has those columns (migration add_po_discount_grand_total.sql). */
function withPoDiscountTotals(base, totals) {
  return {
    ...base,
    discount_amount: totals.discount_amount,
    grand_total: totals.grand_total,
  };
}

async function insertPurchaseOrderRow(payload) {
  let result = await insert('purchase_orders', payload);
  if (
    result.error &&
    (isMissingPoColumnError(result.error, 'discount_amount') ||
      isMissingPoColumnError(result.error, 'grand_total'))
  ) {
    const { discount_amount, grand_total, ...rest } = payload;
    result = await insert('purchase_orders', rest);
  }
  return result;
}

async function updatePurchaseOrderRow(id, companyId, payload) {
  let result = await updateOne('purchase_orders', payload, 'id = $1 AND company_id = $2', [id, companyId]);
  if (
    result.error &&
    (isMissingPoColumnError(result.error, 'discount_amount') ||
      isMissingPoColumnError(result.error, 'grand_total'))
  ) {
    const { discount_amount, grand_total, ...rest } = payload;
    result = await updateOne('purchase_orders', rest, 'id = $1 AND company_id = $2', [id, companyId]);
  }
  return result;
}

// @desc    Get purchase orders for the warehouse
// @route   GET /api/tier6/purchase-orders
// @access  Tier 6 (Store Owner)
exports.getPurchaseOrders = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { status, vendor_id, limit = 50, offset = 0 } = req.query;

    const parts = ['po.company_id = $1'];
    const params = [companyId];
    const limitNum = Number(limit) || 50;
    const offsetNum = Number(offset) || 0;

    if (locationId) {
      params.push(locationId);
      parts.push(`po.source_warehouse_id = $${params.length}`);
    }

    if (status) {
      params.push(status);
      parts.push(`po.status = $${params.length}`);
    }

    if (vendor_id) {
      params.push(vendor_id);
      parts.push(`po.vendor_id = $${params.length}`);
    }

    params.push(limitNum, offsetNum);

    const { data: purchaseOrders, error } = await query(
      `SELECT ${PO_TIER6_LIST_SELECT}
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE ${parts.join(' AND ')}
       ORDER BY po.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    if (error) throw error;

    res.json({
      success: true,
      purchaseOrders: purchaseOrders || [],
      count: purchaseOrders?.length || 0
    });
  } catch (error) {
    console.error('Error fetching purchase orders:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch purchase orders',
      error: error.message
    });
  }
};

// @desc    Get purchase order by ID
// @route   GET /api/tier6/purchase-orders/:id
// @access  Tier 6 (Store Owner)
exports.getPurchaseOrderById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: po, error } = await queryOne(
      `SELECT ${PO_TIER6_DETAIL_SELECT}
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE po.id = $1 AND po.company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;

    if (!po) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found'
      });
    }

    res.json({
      success: true,
      purchaseOrder: po
    });
  } catch (error) {
    console.error('Error fetching purchase order:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch purchase order',
      error: error.message
    });
  }
};

// @desc    Create purchase order (requires T1A approval)
// @route   POST /api/tier6/purchase-orders
// @access  Tier 6 (Store Owner)
exports.createPurchaseOrder = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { vendor_id, expected_date, notes } = req.body;
    const items = await resolvePoItemSkus(companyId, req.body.items || []);

    const isCashPaymentRaw =
      req.body?.is_cash_payment ?? req.body?.cash_payment ?? req.body?.cashPayment ?? false;
    const isCashPayment =
      isCashPaymentRaw === true ||
      isCashPaymentRaw === 1 ||
      isCashPaymentRaw === '1' ||
      String(isCashPaymentRaw).toLowerCase() === 'true';

    if (!vendor_id || !items || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Vendor and items are required'
      });
    }
    if (items.some((item) => !item.sku_id)) {
      return res.status(400).json({
        success: false,
        message: 'Every item needs a SKU code or selected SKU'
      });
    }

    // Fetch tax_rate for each SKU (per-SKU tax from skus table)
    // Cash payment: tax is forced to 0 (tax rates are ignored)
    const skuIds = [...new Set(items.map(i => i.sku_id).filter(Boolean))];
    let skuTaxRates = {};
    let skuDiscountMap = {};
    let skuUomMap = {};
    if (skuIds.length > 0) {
      const skuPh = skuIds.map((_, i) => `$${i + 2}`).join(', ');
      const { data: skuRows } = await query(
        `SELECT id, code, tax_rate, discount_percent, volume_per_unit, weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
         FROM skus WHERE company_id = $1 AND id IN (${skuPh})`,
        [companyId, ...skuIds]
      );
      if (skuRows) {
        skuRows.forEach(s => {
          skuTaxRates[s.id] = Number(s.tax_rate) || 0;
          skuDiscountMap[s.id] = Number(s.discount_percent) || 0;
          skuUomMap[s.id] = s;
        });
      }
    }

    const totals = processPoItemsWithDiscount(
      items,
      skuTaxRates,
      skuDiscountMap,
      skuUomMap,
      isCashPayment
    );
    const processedItems = totals.processedItems;

    // Create PO with draft status (valid po_status enum value)
    const { data: po, error: poError } = await insertPurchaseOrderRow(
      withPoDiscountTotals(
        {
          company_id: companyId,
          vendor_id,
          status: 'draft',
          expected_date: expected_date || null,
          subtotal: totals.subtotal,
          tax: totals.tax,
          total: totals.total,
          is_cash_payment: isCashPayment,
          created_by: userId,
          requires_tier1a_approval: true,
          source_warehouse_id: locationId,
          approval_notes: notes || null,
        },
        totals
      )
    );

    if (poError) throw poError;

    // Insert PO items
    const itemsToInsert = processedItems.map(item => ({
      company_id: companyId,
      po_id: po.id,
      ...item
    }));

    const { error: itemsError } = await insertMany('po_items', itemsToInsert);

    if (itemsError) throw itemsError;

    const { data: completePO, error: completeErr } = await queryOne(
      `SELECT ${PO_TIER6_LIST_SELECT}
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE po.id = $1 AND po.company_id = $2`,
      [po.id, companyId]
    );

    if (completeErr) throw completeErr;

    await insert('user_activity_log', {
      company_id: companyId,
      location_id: locationId,
      user_id: userId,
      activity_type: 'CREATE',
      module: 'purchase_orders',
      action: 'create',
      record_id: po.id,
      new_values: { po_id: po.id, vendor_id, total: totals.grand_total, requires_approval: true },
      tier_level: 6
    });

    res.status(201).json({
      success: true,
      message: 'Purchase order created as draft. Submit it to send for Tier 1A approval.',
      purchaseOrder: completePO || po
    });
  } catch (error) {
    console.error('Error creating purchase order:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create purchase order',
      error: error.message
    });
  }
};

// @desc    Update purchase order (draft only)
// @route   PUT /api/tier6/purchase-orders/:id
// @access  Tier 6 (Store Owner)
exports.updatePurchaseOrder = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;
    const { vendor_id, expected_date, notes } = req.body;
    const items = await resolvePoItemSkus(companyId, req.body.items || []);

    const isCashPaymentRaw =
      req.body?.is_cash_payment ?? req.body?.cash_payment ?? req.body?.cashPayment ?? undefined;
    const hasCashPaymentUpdate = isCashPaymentRaw !== undefined;
    const isCashPayment =
      isCashPaymentRaw === true ||
      isCashPaymentRaw === 1 ||
      isCashPaymentRaw === '1' ||
      String(isCashPaymentRaw).toLowerCase() === 'true';

    // Get current PO
    const { data: currentPO, error: fetchError } = await queryOne(
      `SELECT * FROM purchase_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError || !currentPO) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found'
      });
    }

    // Only allow updates on draft status
    if (currentPO.status !== 'draft') {
      return res.status(400).json({
        success: false,
        message: 'Only draft purchase orders can be updated'
      });
    }

    const updateData = {};
    if (vendor_id) updateData.vendor_id = vendor_id;
    if (expected_date !== undefined) updateData.expected_date = expected_date;
    if (notes !== undefined) updateData.approval_notes = notes;
    if (hasCashPaymentUpdate) updateData.is_cash_payment = isCashPayment;

    const effectiveIsCashPayment =
      hasCashPaymentUpdate ? isCashPayment : (currentPO?.is_cash_payment === true);

    // Update items if provided; recalc totals using per-line discount + per-SKU tax
    if (items && items.length > 0) {
      if (items.some((item) => !item.sku_id)) {
        return res.status(400).json({
          success: false,
          message: 'Every item needs a SKU code or selected SKU'
        });
      }
      const hasAllocations = await poHasBranchAllocations(companyId, id);
      if (hasAllocations) {
        return res.status(400).json({
          success: false,
          message:
            'This purchase order has branch order allocations. Line items cannot be changed until linked branch orders are rejected or quantities are released.',
        });
      }

      await remove('po_items', 'po_id = $1', [id]);

      const skuIds = [...new Set(items.map(i => i.sku_id).filter(Boolean))];
      let skuTaxRates = {};
      let skuDiscountMap = {};
      let skuUomMap = {};
      if (skuIds.length > 0) {
        const skuPh = skuIds.map((_, i) => `$${i + 2}`).join(', ');
        const { data: skuRows } = await query(
          `SELECT id, code, tax_rate, discount_percent, volume_per_unit, weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
           FROM skus WHERE company_id = $1 AND id IN (${skuPh})`,
          [companyId, ...skuIds]
        );
        if (skuRows) {
          skuRows.forEach(s => {
            skuTaxRates[s.id] = Number(s.tax_rate) || 0;
            skuDiscountMap[s.id] = Number(s.discount_percent) || 0;
            skuUomMap[s.id] = s;
          });
        }
      }

      const totals = processPoItemsWithDiscount(
        items,
        skuTaxRates,
        skuDiscountMap,
        skuUomMap,
        effectiveIsCashPayment
      );

      const processedItems = totals.processedItems.map((item) => ({
        company_id: companyId,
        po_id: id,
        ...item,
      }));

      const { error: poItemsInsertErr } = await insertMany('po_items', processedItems);
      if (poItemsInsertErr) throw poItemsInsertErr;

      Object.assign(
        updateData,
        withPoDiscountTotals(
          {
            subtotal: totals.subtotal,
            tax: totals.tax,
            total: totals.total,
          },
          totals
        )
      );
    }

    updateData.updated_at = new Date().toISOString();

    const { data: updatedPO, error } = await updatePurchaseOrderRow(id, companyId, updateData);

    if (error) throw error;

    res.json({
      success: true,
      message: 'Purchase order updated successfully',
      purchaseOrder: updatedPO
    });
  } catch (error) {
    console.error('Error updating purchase order:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update purchase order',
      error: error.message
    });
  }
};

// @desc    Submit draft PO for approval (moves to pending_tier1a / pending_tier1)
// @route   POST /api/tier6/purchase-orders/:id/submit
// @access  Tier 6 (Store Owner)
exports.submitPurchaseOrder = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;

    const { data: currentPO, error: fetchError } = await queryOne(
      `SELECT id, status, total, requires_tier1a_approval FROM purchase_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError || !currentPO) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found'
      });
    }

    if (currentPO.status !== 'draft') {
      return res.status(400).json({
        success: false,
        message: 'Only draft purchase orders can be submitted'
      });
    }

    const { data: updated, error } = await updateOne(
      'purchase_orders',
      {
        status: 'pending_tier1a',
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    const t1aNotif = await notifyTierAudience({
      companyId,
      locationId,
      targetTierLevels: [11],
      type: NOTIFICATION_TYPES.PO_APPROVAL_NEEDED,
      message: `Warehouse PO #${id.substring(0, 8)} submitted and requires your approval`,
      severity: SEVERITY.HIGH,
      actionLink: `/tier1a/inventory?tab=approvals`,
    });
    if (!t1aNotif.success) {
      console.warn('Failed to notify Tier 1A for warehouse PO submit:', t1aNotif.error);
    }

    res.json({
      success: true,
      message: 'Purchase order submitted for Tier 1A approval',
      purchaseOrder: updated
    });
  } catch (error) {
    console.error('Error submitting purchase order:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit purchase order',
      error: error.message
    });
  }
};

// @desc    Receive approved PO — update inventory and set status to received
// @route   POST /api/tier6/purchase-orders/:id/receive
// @access  Tier 6 (Store Owner) — only for POs belonging to their warehouse
exports.receivePurchaseOrder = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;

    const { data: existingPO, error: fetchError } = await queryOne(
      `SELECT * FROM purchase_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError || !existingPO) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found'
      });
    }

    if (String(existingPO.status) === 'received') {
      return res.status(400).json({
        success: false,
        message: 'This purchase order has already been received'
      });
    }

    if (String(existingPO.status) !== 'approved') {
      return res.status(400).json({
        success: false,
        message: 'Only approved purchase orders can be received'
      });
    }

    let { data: lineItems, error: lineErr } = await query(
      `SELECT id, sku_id, qty, qty_branch_allocated, unit_cost, total_cost
       FROM po_items WHERE po_id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (lineErr) {
      console.error('receivePurchaseOrder: po_items query error', lineErr);
      return res.status(500).json({
        success: false,
        message: 'Failed to load purchase order line items',
        error: lineErr.message
      });
    }

    if (!lineItems || lineItems.length === 0) {
      const { data: looseLines, error: looseErr } = await query(
        `SELECT id, sku_id, qty, qty_branch_allocated, unit_cost, total_cost, company_id
         FROM po_items WHERE po_id = $1`,
        [id]
      );
      if (!looseErr && looseLines?.length) {
        const filtered = looseLines.filter(
          (r) => !r.company_id || String(r.company_id) === String(companyId)
        );
        if (filtered.length) lineItems = filtered;
      }
    }

    if (!lineItems || lineItems.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'This purchase order has no line items; nothing to add to stock.'
      });
    }

    const { data: staffRow } = await queryMaybeOne(
      `SELECT location_id, assigned_locations FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    const allowedLocationIds = new Set();
    if (locationId) allowedLocationIds.add(String(locationId));
    if (staffRow?.location_id) allowedLocationIds.add(String(staffRow.location_id));
    if (Array.isArray(staffRow?.assigned_locations)) {
      staffRow.assigned_locations.forEach((lid) => {
        if (lid != null && lid !== '') allowedLocationIds.add(String(lid));
      });
    }

    if (allowedLocationIds.size === 0) {
      return res.status(400).json({
        success: false,
        message:
          'No warehouse location is linked to your account. Ask an admin to set your staff primary location (or assigned locations).'
      });
    }

    const whFromPo = existingPO.source_warehouse_id || existingPO.location_id || null;
    let targetLocationId = whFromPo;

    if (!targetLocationId) {
      if (locationId && allowedLocationIds.has(String(locationId))) {
        targetLocationId = locationId;
      } else if (allowedLocationIds.size === 1) {
        targetLocationId = [...allowedLocationIds][0];
      } else {
        return res.status(400).json({
          success: false,
          message:
            'This PO has no receiving warehouse on file, and your profile has multiple locations. Set source warehouse on the PO or use a single-warehouse staff assignment.'
        });
      }
    }

    if (!allowedLocationIds.has(String(targetLocationId))) {
      return res.status(403).json({
        success: false,
        message:
          'You can only receive this PO at a warehouse linked to your staff profile (primary or assigned locations).'
      });
    }

    const stockUpdates = [];
    const stockErrors = [];

    const skuIdsForReceive = [...new Set(lineItems.map((it) => it.sku_id).filter(Boolean))];
    let skuRowsForReceive = [];
    if (skuIdsForReceive.length > 0) {
      const skuPh = skuIdsForReceive.map((_, i) => `$${i + 2}`).join(', ');
      const { data } = await query(
        `SELECT id, code, volume_per_unit, weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
         FROM skus WHERE company_id = $1 AND id IN (${skuPh})`,
        [companyId, ...skuIdsForReceive]
      );
      skuRowsForReceive = data || [];
    }
    const skuReceiveMap = {};
    skuRowsForReceive.forEach((s) => { skuReceiveMap[s.id] = s; });

    for (const item of lineItems) {
      const { sku_id, qty, id: poItemId } = item;
      const allocatedBranch = parseFloat(item.qty_branch_allocated) || 0;
      const qtyAdd = Math.max(0, parseFloat(qty) - allocatedBranch);

      if (qtyAdd <= 0) {
        continue;
      }

      const skuRow = skuReceiveMap[sku_id];
      const perUnitResolved = skuRow
        ? resolvePerUnitConversion(skuRow, item)
        : null;

      if (poItemId && perUnitResolved) {
        await updateOne(
          'po_items',
          buildPerUnitConversionFields(perUnitResolved),
          'id = $1 AND company_id = $2',
          [poItemId, companyId]
        );
      }

      try {
        const { data: stockData, error: stockCheckError } = await query(
          `SELECT * FROM stock
           WHERE company_id = $1 AND location_id = $2 AND sku_id = $3
           LIMIT 1`,
          [companyId, targetLocationId, sku_id]
        );

        if (stockCheckError) {
          throw stockCheckError;
        }

        const existingStock = stockData && stockData.length > 0 ? stockData[0] : null;
        const qtyAddResolved = qtyAdd;

        if (existingStock) {
          const newOnHand = parseFloat(existingStock.on_hand) + qtyAddResolved;

          const { data: updatedStock, error: updateError } = await updateOne(
            'stock',
            {
              on_hand: newOnHand,
              last_counted_at: new Date().toISOString()
            },
            'id = $1',
            [existingStock.id]
          );

          if (updateError) throw updateError;
          stockUpdates.push(updatedStock);
        } else {
          const { data: newStock, error: createError } = await insert('stock', {
              company_id: companyId,
              location_id: targetLocationId,
              sku_id,
              on_hand: qtyAddResolved,
              reserved: 0,
              last_counted_at: new Date().toISOString()
            });

          if (createError) throw createError;
          stockUpdates.push(newStock);
        }

        await insert('stock_txns', {
            company_id: companyId,
            sku_id,
            location_id: targetLocationId,
            qty: qtyAddResolved,
            reason: 'po_received',
            po_id: id,
            meta: {
              received_by: userId,
              po_id: id,
              po_line_qty: parseFloat(qty),
              branch_allocated: allocatedBranch,
            }
          });
      } catch (stockErr) {
        console.error(`Error updating stock for SKU ${sku_id}:`, stockErr);
        stockErrors.push({ sku_id, error: stockErr.message });
      }
    }

    if (stockErrors.length > 0) {
      return res.status(500).json({
        success: false,
        message: `Failed to update stock for ${stockErrors.length} item(s)`,
        errors: stockErrors
      });
    }

    const poUpdate = {
      status: 'received',
      updated_at: new Date().toISOString()
    };
    if (!existingPO.source_warehouse_id) {
      poUpdate.source_warehouse_id = targetLocationId;
    }

    const { data: updatedPO, error: updatePOError } = await updateOne(
      'purchase_orders',
      poUpdate,
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (updatePOError) throw updatePOError;

    try {
      await insert('goods_receipts', {
          company_id: companyId,
          po_id: id,
          location_id: targetLocationId,
          received_at: new Date().toISOString(),
          meta: {
            received_by: userId,
            received_items: lineItems.map((it) => ({
              sku_id: it.sku_id,
              po_line_qty: parseFloat(it.qty),
              branch_allocated: parseFloat(it.qty_branch_allocated) || 0,
              qty_received: Math.max(0, parseFloat(it.qty) - (parseFloat(it.qty_branch_allocated) || 0)),
            }))
          }
        });
    } catch (receiptErr) {
      console.warn('Failed to create goods receipt record:', receiptErr);
    }

    res.json({
      success: true,
      message: 'Purchase order received and inventory updated successfully',
      purchaseOrder: updatedPO,
      stock_updates: stockUpdates.length
    });
  } catch (error) {
    console.error('Error receiving purchase order:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to receive purchase order',
      error: error.message
    });
  }
};

// @desc    Get PO statistics
// @route   GET /api/tier6/purchase-orders/stats
// @access  Tier 6 (Store Owner)
exports.getPOStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { data: pos, error } = await query(
      `SELECT id, status, total, grand_total FROM purchase_orders WHERE company_id = $1`,
      [companyId]
    );

    if (error) throw error;

    const stats = {
      draft: 0,
      submitted: 0,
      pending_tier1: 0,
      pending_tier1a: 0,
      approved: 0,
      finalized: 0,
      received: 0,
      cancelled: 0,
      totalValue: 0
    };

    pos?.forEach(po => {
      if (stats[po.status] !== undefined) {
        stats[po.status]++;
      } else if (po.status === 'pending_tier1' || po.status === 'pending_tier1a') {
        stats[po.status]++;
      }
      if (po.status !== 'cancelled') {
        stats.totalValue += Number(po.grand_total ?? po.total ?? 0);
      }
    });

    res.json({
      success: true,
      stats
    });
  } catch (error) {
    console.error('Error fetching PO stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch purchase order statistics',
      error: error.message
    });
  }
};

/** Same HTML/PDF generation as Tier 1 (re-fetch by id with full po_items + vendor). */
exports.generatePurchaseOrderPDF = require('../tier1/purchaseOrdersController').generatePurchaseOrderPDF;
