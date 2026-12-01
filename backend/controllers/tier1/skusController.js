const { query, queryOne, insert, insertMany, updateOne, remove, pool } = require("../../utils/pg");
const fs = require('fs');
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");
const {
  deleteSkuImageFile,
  resolveSkuImagePath,
  saveCompressedSkuImage,
  safeUnlinkSync,
} = require('../../utils/skuImageStorage');

// Cache for valid SKU categories (enum values)
let validCategoriesCache = null;
let categoriesCacheTime = null;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

// Helper function to get existing categories for suggestions
async function getValidCategories() {
  // Return cached values if still valid
  if (validCategoriesCache && categoriesCacheTime && (Date.now() - categoriesCacheTime < CACHE_DURATION)) {
    return validCategoriesCache;
  }
  
  // Default categories to suggest
  const defaultCategories = ['parts', 'consumables', 'chemicals', 'tools', 'accessories', 'fluids', 'filters', 'electrical', 'other'];
  
  try {
    // Get unique categories from existing SKUs
    const { data: skuData, error: skuError } = await query(
      'SELECT category FROM skus'
    );
    
    if (!skuError && skuData && skuData.length > 0) {
      const existingCategories = [...new Set(skuData.map(s => s.category).filter(Boolean))].sort();
      // Merge existing categories with defaults (remove duplicates)
      validCategoriesCache = [...new Set([...existingCategories, ...defaultCategories])].sort();
      categoriesCacheTime = Date.now();
      return validCategoriesCache;
    }
    
    // If no SKUs exist, return default categories
    validCategoriesCache = defaultCategories;
    categoriesCacheTime = Date.now();
    return defaultCategories;
  } catch (err) {
    console.error('Error fetching categories:', err.message);
    return defaultCategories;
  }
}

// Helper function to normalize and validate category
async function validateCategory(category) {
  if (!category) return { valid: false, message: 'Category is required' };
  
  // Normalize: lowercase, trim, replace spaces with underscores for consistency
  const normalizedCategory = category.toLowerCase().trim().replace(/\s+/g, '_');
  
  if (!normalizedCategory) {
    return { valid: false, message: 'Category is required' };
  }
  
  // Allow any category value (TEXT column supports dynamic categories)
  return { valid: true, category: normalizedCategory };
}

const {
  NOTIFICATION_TYPES,
  SEVERITY,
  notifyTierAudience,
} = require('../../utils/notificationHelper');
const {
  normalizeUnitOfProcurement,
  buildSkuUomPayload,
  parseOptionalNumeric,
} = require('../../utils/skuUomHelper');
const { generateSkuCode } = require('../../utils/skuCodeHelper');

function parseJsonField(value, fallback) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function parseServiceIds(value) {
  const parsed = parseJsonField(value, value);
  if (Array.isArray(parsed)) return parsed.filter(Boolean);
  if (typeof parsed === 'string' && parsed.trim()) {
    return parsed.split(/[|,;]/).map((v) => parseInt(String(v).trim(), 10)).filter((v) => !Number.isNaN(v));
  }
  return [];
}

async function applySkuImageUpload(req, companyId, skuId, existingImageFileName) {
  if (req.file?.path) {
    if (existingImageFileName) {
      deleteSkuImageFile(companyId, existingImageFileName);
    }
    const imageFileName = await saveCompressedSkuImage(req.file.path, companyId, skuId);
    const { error } = await updateOne(
      'skus',
      { image_file_name: imageFileName },
      'id = $1 AND company_id = $2',
      [skuId, companyId]
    );
    if (error) throw error;
    return imageFileName;
  }

  if (req.body.remove_image === 'true' || req.body.remove_image === true) {
    if (existingImageFileName) {
      deleteSkuImageFile(companyId, existingImageFileName);
    }
    const { error } = await updateOne(
      'skus',
      { image_file_name: null },
      'id = $1 AND company_id = $2',
      [skuId, companyId]
    );
    if (error) throw error;
    return null;
  }

  return existingImageFileName ?? null;
}

async function notifySkuApprovalNeeded(companyId, message, actionLink) {
  const result = await notifyTierAudience({
    companyId,
    targetTierLevels: [11],
    type: NOTIFICATION_TYPES.PO_APPROVAL_NEEDED,
    message,
    severity: SEVERITY.HIGH,
    actionLink,
  });
  if (!result.success) {
    console.warn('SKU approval notification failed:', result.error);
  }
  return result;
}

// 📌 Get all SKUs (with services used by each SKU)
exports.getAllSKUs = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { category, search, active_only } = req.query;

    let sql = 'SELECT * FROM skus WHERE company_id = $1';
    const params = [companyId];
    let idx = 2;

    // Apply filters
    if (category) {
      sql += ` AND category = $${idx++}`;
      params.push(category);
    }
    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      sql += ` AND (code ILIKE $${idx} OR name ILIKE $${idx} OR brand ILIKE $${idx})`;
      params.push(`%${safeSearch}%`);
      idx++;
    }

    // ORDER BY must come before LIMIT (Postgres syntax)
    sql += ' ORDER BY code ASC';
    if (safeSearch) {
      sql += ' LIMIT 120';
    }

    const { data, error } = await query(sql, params);

    if (error) throw error;

    // Attach services for each SKU (from sku_services junction, if table exists)
    const skuIds = (data || []).map((s) => s.id);
    if (skuIds.length > 0) {
      try {
        const { data: links } = await query(
          'SELECT sku_id, service_id FROM sku_services WHERE company_id = $1 AND sku_id = ANY($2::uuid[])',
          [companyId, skuIds]
        );
        const { data: svcRows } = await query(
          'SELECT id, name FROM services WHERE company_id = $1',
          [companyId]
        );
        const svcMap = (svcRows || []).reduce((acc, s) => { acc[s.id] = s; return acc; }, {});
        const bySku = (links || []).reduce((acc, l) => {
          if (!acc[l.sku_id]) acc[l.sku_id] = [];
          if (svcMap[l.service_id]) acc[l.sku_id].push(svcMap[l.service_id]);
          return acc;
        }, {});
        data.forEach((s) => {
          s.services = bySku[s.id] || [];
          s.service_ids = (bySku[s.id] || []).map((x) => x.id);
        });
      } catch (_) {
        // sku_services table may not exist yet
        data.forEach((s) => { s.services = []; s.service_ids = []; });
      }
    } else {
      data.forEach((s) => { s.services = []; s.service_ids = []; });
    }

    res.json({
      success: true,
      count: data.length,
      skus: data
    });
  } catch (err) {
    console.error("Error in getAllSKUs:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch SKUs",
      error: err.message 
    });
  }
};

// 📌 Get SKU by ID (with services)
exports.getSKUById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      'SELECT * FROM skus WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({ 
        success: false, 
        message: "SKU not found" 
      });
    }

    try {
      const { data: links } = await query(
        'SELECT service_id FROM sku_services WHERE company_id = $1 AND sku_id = $2',
        [companyId, id]
      );
      const serviceIds = (links || []).map((l) => l.service_id).filter(Boolean);
      if (serviceIds.length > 0) {
        const { data: svcRows } = await query(
          'SELECT id, name FROM services WHERE id = ANY($1::uuid[])',
          [serviceIds]
        );
        data.services = svcRows || [];
        data.service_ids = (svcRows || []).map((s) => s.id);
      } else {
        data.services = [];
        data.service_ids = [];
      }
    } catch (_) {
      data.services = [];
      data.service_ids = [];
    }

    res.json({
      success: true,
      sku: data
    });
  } catch (err) {
    console.error("Error in getSKUById:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch SKU",
      error: err.message 
    });
  }
};

// 📌 Create new SKU
exports.createSKU = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const {
      code,
      name,
      category,
      brand,
      description,
      attributes, 
      cost, 
      reorder_point,
      min_quantity_ordered,
      is_priority_item,
      consumption, 
      service_ids,
      tax_type_id,
      tax_rate,
      unit_of_procurement,
      volume_per_unit,
      weight_per_unit,
      length_per_unit,
      per_unit_uom
    } = req.body;

    // Treat Tier 1A (11) as Tier 1 for access control
    const effectiveTierLevel = tierLevel === 11 ? 1 : tierLevel;

    // Tier 1, Tier 2, and Tier 6 (warehouse) can create SKUs
    if (effectiveTierLevel > 2 && tierLevel !== 6) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1, Tier 2, and warehouse users can create SKUs"
      });
    }

    // Validate required fields (code is optional — auto-generated when blank)
    if (!name || !category) {
      return res.status(400).json({
        success: false,
        message: "Name and category are required"
      });
    }

    // Validate category against enum values
    const categoryValidation = await validateCategory(category);
    if (!categoryValidation.valid) {
      return res.status(400).json({
        success: false,
        message: categoryValidation.message,
        validCategories: categoryValidation.validCategories
      });
    }

    const trimmedCode = code != null ? String(code).trim() : '';
    const useAutoCode = !trimmedCode;
    let resolvedCode = trimmedCode;

    if (!useAutoCode) {
      const { data: existingSKU } = await queryOne(
        'SELECT id FROM skus WHERE company_id = $1 AND code = $2',
        [companyId, resolvedCode]
      );

      if (existingSKU) {
        return res.status(400).json({
          success: false,
          message: "SKU code already exists"
        });
      }
    }

    const validConsumption = consumption === 'partial' ? 'partial' : 'absolute';
    const parsedAttributes = parseJsonField(attributes, attributes || {});
    const uomPayload = buildSkuUomPayload({
      unit_of_procurement,
      volume_per_unit,
      weight_per_unit,
      length_per_unit,
      per_unit_uom,
    });

    const insertPayload = {
      company_id: companyId,
      name,
      category: categoryValidation.category,
      brand: brand || null,
      description: description?.trim() || null,
      attributes: parsedAttributes || {},
      cost: cost || null,
      reorder_point: reorder_point || null,
      min_quantity_ordered: min_quantity_ordered != null && min_quantity_ordered !== '' ? parseFloat(min_quantity_ordered) : null,
      is_priority_item: is_priority_item === true || is_priority_item === 'true',
      consumption: validConsumption,
      tax_type_id: tax_type_id || null,
      tax_rate: tax_rate != null ? parseFloat(tax_rate) : 0,
      unit_of_procurement: uomPayload.unit_of_procurement || normalizeUnitOfProcurement(unit_of_procurement),
      volume_per_unit: uomPayload.volume_per_unit ?? null,
      weight_per_unit: uomPayload.weight_per_unit ?? null,
      length_per_unit: uomPayload.length_per_unit ?? null,
      per_unit_uom: uomPayload.per_unit_uom ?? null,
    };

    let data;
    let error;
    const maxAutoCodeRetries = 5;

    for (let attempt = 0; attempt < maxAutoCodeRetries; attempt++) {
      if (useAutoCode) {
        resolvedCode = await generateSkuCode(companyId, categoryValidation.category);
      }

      ({ data, error } = await insert('skus', { ...insertPayload, code: resolvedCode }));

      if (!error) break;

      if (useAutoCode && error.code === '23505') {
        continue;
      }

      if (req.file?.path) safeUnlinkSync(req.file.path);
      throw error;
    }

    if (error) {
      if (req.file?.path) safeUnlinkSync(req.file.path);
      throw error;
    }

    // Link SKU to services (sku_services junction)
    const serviceIds = parseServiceIds(service_ids);
    if (serviceIds.length > 0) {
      try {
        const rows = serviceIds.map((service_id) => ({
          company_id: companyId,
          sku_id: data.id,
          service_id
        }));
        await insertMany('sku_services', rows);
      } catch (linkErr) {
        console.warn('sku_services insert skipped:', linkErr.message);
      }
    }

    if (req.file) {
      await applySkuImageUpload(req, companyId, data.id, null);
      const { data: skuWithImage } = await queryOne(
        'SELECT * FROM skus WHERE id = $1 AND company_id = $2',
        [data.id, companyId]
      );
      if (skuWithImage) {
        data.image_file_name = skuWithImage.image_file_name;
      }
    }

    res.status(201).json({
      success: true,
      message: "SKU created successfully",
      sku: data
    });
  } catch (err) {
    console.error("Error in createSKU:", err);
    if (req.file?.path) safeUnlinkSync(req.file.path);
    
    // Handle enum validation error - need to run migration to change column to TEXT
    if (err.code === '22P02' && err.message?.includes('sku_category')) {
      return res.status(400).json({ 
        success: false, 
        message: `Database requires migration: Please run 'change_sku_category_to_text.sql' to enable custom categories. Error: ${err.message}`,
        needsMigration: true
      });
    }
    
    res.status(500).json({ 
      success: false, 
      message: "Failed to create SKU",
      error: err.message 
    });
  }
};

// 📌 Update only SKU discount (Tier 6 / Warehouse only – other SKU fields are not allowed)
exports.updateSkuDiscountOnly = async (req, res) => {
  try {
    const { companyId, tierLevel, id: userId } = req.user;
    const { id } = req.params;
    const { discount_percent } = req.body;

    // Only Tier 6 (warehouse) can update discount
    if (tierLevel !== 6) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 6 (warehouse) can update SKU discount"
      });
    }

    const value = Math.min(100, Math.max(0, parseFloat(discount_percent) || 0));

    // Priority items: discount change requires Tier 1A approval
    const { data: existingSku } = await queryOne(
      'SELECT id, is_priority_item, discount_percent FROM skus WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );
    if (!existingSku) {
      return res.status(404).json({ success: false, message: "SKU not found" });
    }
    if (existingSku.is_priority_item) {
      await insert('sku_price_discount_approvals', {
        company_id: companyId,
        sku_id: id,
        field_changed: 'discount_percent',
        old_value: existingSku.discount_percent,
        new_value: value,
        requested_by: userId,
        status: 'pending'
      });
      await notifySkuApprovalNeeded(companyId, `Priority SKU discount change requires your approval`, `/tier1a/inventory?tab=approvals`);
      return res.json({
        success: true,
        message: "Discount change submitted for Tier 1A approval. It will take effect after approval.",
        sku: existingSku,
        pending_approval: true
      });
    }

    const { data, error } = await updateOne(
      'skus',
      { discount_percent: value },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Discount updated successfully",
      sku: data
    });
  } catch (err) {
    console.error("Error in updateSkuDiscountOnly:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update discount",
      error: err.message
    });
  }
};

// 📌 Update only SKU tax (Tier 6 / Warehouse only)
exports.updateSkuTaxOnly = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { id } = req.params;
    const { tax_rate, tax_type_id } = req.body;

    if (tierLevel !== 6) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 6 (warehouse) can update SKU tax",
      });
    }

    const rate =
      tax_rate != null && tax_rate !== ""
        ? Math.max(0, parseFloat(tax_rate) || 0)
        : 0;
    const typeId = tax_type_id ? tax_type_id : null;

    const { data: existingSku } = await queryOne(
      'SELECT id FROM skus WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );
    if (!existingSku) {
      return res.status(404).json({ success: false, message: "SKU not found" });
    }

    const { data, error } = await updateOne(
      'skus',
      { tax_rate: rate, tax_type_id: typeId },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Tax updated successfully",
      sku: data,
    });
  } catch (err) {
    console.error("Error in updateSkuTaxOnly:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update tax",
      error: err.message,
    });
  }
};

// 📌 Update SKU
exports.updateSKU = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { id } = req.params;
    const updates = req.body;

    // Treat Tier 1A (11) as Tier 1 for access control
    const effectiveTierLevel = tierLevel === 11 ? 1 : tierLevel;

    // Tier 1, Tier 2, and Tier 6 (warehouse) can update SKUs (discount-only updates use a separate endpoint)
    if (effectiveTierLevel > 2 && tierLevel !== 6) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1, Tier 2, and warehouse users can update SKUs"
      });
    }

    // Check if SKU code is being updated and if it's unique
    if (updates.code) {
      const { data: existingSKU } = await queryOne(
        'SELECT id FROM skus WHERE company_id = $1 AND code = $2 AND id <> $3',
        [companyId, updates.code, id]
      );

      if (existingSKU) {
        return res.status(400).json({
          success: false,
          message: "SKU code already exists"
        });
      }
    }

    // If category is being updated, normalize
    if (updates.category) {
      updates.category = updates.category.toLowerCase(); // Normalize to lowercase
    }

    // service_ids go to sku_services, not skus table
    const serviceIds = updates.service_ids;
    delete updates.service_ids;
    delete updates.remove_image;

    const parsedServiceIds = serviceIds !== undefined ? parseServiceIds(serviceIds) : undefined;

    // Validate consumption if provided
    if (updates.consumption !== undefined) {
      updates.consumption = updates.consumption === 'partial' ? 'partial' : 'absolute';
    }

    // Only allow columns that exist in skus table (avoid PGRST204 for optional migrations)
    const allowedKeys = ['code', 'name', 'category', 'brand', 'description', 'attributes', 'cost', 'reorder_point', 'min_quantity_ordered', 'is_priority_item', 'consumption', 'tax_type_id', 'tax_rate', 'discount_percent', 'unit_of_procurement', 'volume_per_unit', 'weight_per_unit', 'length_per_unit', 'per_unit_uom'];
    const safeUpdates = {};
    allowedKeys.forEach(k => { if (updates[k] !== undefined) safeUpdates[k] = updates[k]; });
    const uomPatch = buildSkuUomPayload(safeUpdates);
    Object.assign(safeUpdates, uomPatch);
    if (safeUpdates.tax_type_id !== undefined) safeUpdates.tax_type_id = safeUpdates.tax_type_id || null;
    if (safeUpdates.tax_rate != null) safeUpdates.tax_rate = parseFloat(safeUpdates.tax_rate) || 0;
    if (safeUpdates.tax_type_id === null) safeUpdates.tax_rate = 0;
    if (safeUpdates.discount_percent != null) safeUpdates.discount_percent = Math.min(100, Math.max(0, parseFloat(safeUpdates.discount_percent) || 0));
    if (safeUpdates.cost !== undefined) safeUpdates.cost = parseOptionalNumeric(safeUpdates.cost);
    if (safeUpdates.reorder_point !== undefined) safeUpdates.reorder_point = parseOptionalNumeric(safeUpdates.reorder_point);
    if (safeUpdates.min_quantity_ordered !== undefined) safeUpdates.min_quantity_ordered = parseOptionalNumeric(safeUpdates.min_quantity_ordered);
    if (safeUpdates.is_priority_item !== undefined) safeUpdates.is_priority_item = safeUpdates.is_priority_item === true || safeUpdates.is_priority_item === 'true';
    if (safeUpdates.description !== undefined) safeUpdates.description = safeUpdates.description?.trim() || null;
    if (safeUpdates.attributes !== undefined) safeUpdates.attributes = parseJsonField(safeUpdates.attributes, safeUpdates.attributes || {});

    const { data: existingSkuRow } = await queryOne(
      'SELECT image_file_name FROM skus WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (!existingSkuRow) {
      if (req.file?.path) safeUnlinkSync(req.file.path);
      return res.status(404).json({
        success: false,
        message: "SKU not found"
      });
    }

    // Priority items: cost and discount_percent changes require Tier 1A approval
    const isChangingPriceOrDiscount = (safeUpdates.cost !== undefined) || (safeUpdates.discount_percent !== undefined);
    if (isChangingPriceOrDiscount) {
      const { data: existingSku } = await queryOne(
        'SELECT is_priority_item, cost, discount_percent FROM skus WHERE id = $1 AND company_id = $2',
        [id, companyId]
      );
      if (existingSku?.is_priority_item) {
        const approvalsToCreate = [];
        if (safeUpdates.cost !== undefined) {
          approvalsToCreate.push({ field: 'cost', oldVal: existingSku.cost, newVal: parseFloat(safeUpdates.cost) });
          delete safeUpdates.cost;
        }
        if (safeUpdates.discount_percent !== undefined) {
          approvalsToCreate.push({ field: 'discount_percent', oldVal: existingSku.discount_percent, newVal: parseFloat(safeUpdates.discount_percent) });
          delete safeUpdates.discount_percent;
        }
        for (const a of approvalsToCreate) {
          await insert('sku_price_discount_approvals', {
            company_id: companyId,
            sku_id: id,
            field_changed: a.field,
            old_value: a.oldVal,
            new_value: a.newVal,
            requested_by: req.user.id,
            status: 'pending'
          });
        }
        await notifySkuApprovalNeeded(companyId, `Priority SKU price/discount change requires your approval`, `/tier1a/inventory?tab=approvals`);
        // Apply any other safeUpdates (non cost/discount) if present
        if (Object.keys(safeUpdates).length > 0) {
          await updateOne('skus', safeUpdates, 'id = $1 AND company_id = $2', [id, companyId]);
        }
        await applySkuImageUpload(req, companyId, id, existingSkuRow.image_file_name);
        const { data: skuAfter } = await queryOne(
          'SELECT * FROM skus WHERE id = $1 AND company_id = $2',
          [id, companyId]
        );
        if (parsedServiceIds !== undefined) {
          try {
            await remove('sku_services', 'sku_id = $1 AND company_id = $2', [id, companyId]);
            if (parsedServiceIds.length > 0) {
              const rows = parsedServiceIds.map((service_id) => ({
                company_id: companyId,
                sku_id: id,
                service_id
              }));
              await insertMany('sku_services', rows);
            }
          } catch (linkErr) {
            console.warn('sku_services sync skipped:', linkErr.message);
          }
        }
        return res.json({ success: true, message: "Cost/discount changes submitted for Tier 1A approval.", sku: skuAfter, pending_approval: true });
      }
    }

    let data;
    let error;
    if (Object.keys(safeUpdates).length > 0) {
      ({ data, error } = await updateOne(
        'skus',
        safeUpdates,
        'id = $1 AND company_id = $2',
        [id, companyId]
      ));
    } else {
      ({ data, error } = await queryOne(
        'SELECT * FROM skus WHERE id = $1 AND company_id = $2',
        [id, companyId]
      ));
    }

    if (error) {
      if (req.file?.path) safeUnlinkSync(req.file.path);
      throw error;
    }

    if (!data) {
      if (req.file?.path) safeUnlinkSync(req.file.path);
      return res.status(404).json({ 
        success: false, 
        message: "SKU not found" 
      });
    }

    await applySkuImageUpload(req, companyId, id, existingSkuRow.image_file_name);

    // Sync sku_services when service_ids provided
    if (parsedServiceIds !== undefined) {
      try {
        await remove('sku_services', 'sku_id = $1 AND company_id = $2', [id, companyId]);
        if (parsedServiceIds.length > 0) {
          const rows = parsedServiceIds.map((service_id) => ({
            company_id: companyId,
            sku_id: id,
            service_id
          }));
          await insertMany('sku_services', rows);
        }
      } catch (linkErr) {
        console.warn('sku_services sync skipped:', linkErr.message);
      }
    }

    const { data: skuFinal } = await queryOne(
      'SELECT * FROM skus WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    res.json({
      success: true,
      message: "SKU updated successfully",
      sku: skuFinal || data
    });
  } catch (err) {
    console.error("Error in updateSKU:", err);
    if (req.file?.path) safeUnlinkSync(req.file.path);
    res.status(500).json({ 
      success: false, 
      message: "Failed to update SKU",
      error: err.message 
    });
  }
};

// 📌 Delete SKU
exports.deleteSKU = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { id } = req.params;

    // Treat Tier 1A (11) as Tier 1 for access control
    const effectiveTierLevel = tierLevel === 11 ? 1 : tierLevel;

    // Only Tier 1 and Tier 2 can delete SKUs
    if (effectiveTierLevel > 2) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1 and Tier 2 users can delete SKUs"
      });
    }

    // Check if SKU has stock entries
    const { data: stockData } = await query(
      'SELECT id FROM stock WHERE sku_id = $1 LIMIT 1',
      [id]
    );

    if (stockData && stockData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete SKU with existing stock records. Please remove all stock first."
      });
    }

    const { data: skuToDelete } = await queryOne(
      'SELECT image_file_name FROM skus WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    const { error } = await remove(
      'skus',
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    if (skuToDelete?.image_file_name) {
      deleteSkuImageFile(companyId, skuToDelete.image_file_name);
    }

    res.json({
      success: true,
      message: "SKU deleted successfully"
    });
  } catch (err) {
    console.error("Error in deleteSKU:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to delete SKU",
      error: err.message 
    });
  }
};

// 📌 Get SKU categories (returns valid enum categories)
exports.getSKUCategories = async (req, res) => {
  try {
    // Get valid categories from enum
    const validCategories = await getValidCategories();

    res.json({
      success: true,
      categories: validCategories
    });
  } catch (err) {
    console.error("Error in getSKUCategories:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch SKU categories",
      error: err.message 
    });
  }
};

// 📌 Get Priority Items (items that need special handling)
exports.getPriorityItems = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { imported_only, needs_reorder } = req.query;

    let sql = `SELECT * FROM skus WHERE company_id = $1 AND is_priority_item = true`;
    const params = [companyId];

    if (imported_only === 'true') {
      sql += ` AND is_imported = true`;
    }

    sql += ' ORDER BY code ASC';

    const { data: skus, error } = await query(sql, params);

    if (error) throw error;

    // If needs_reorder filter, check stock levels
    let result = skus || [];
    if (needs_reorder === 'true') {
      const skuIds = result.map(s => s.id);
      if (skuIds.length > 0) {
        // Get current stock levels
        const { data: stockData } = await query(
          'SELECT sku_id, on_hand, reserved FROM stock WHERE company_id = $1 AND sku_id = ANY($2::uuid[])',
          [companyId, skuIds]
        );

        const stockMap = {};
        (stockData || []).forEach(s => {
          if (!stockMap[s.sku_id]) {
            stockMap[s.sku_id] = { total_on_hand: 0, total_reserved: 0 };
          }
          stockMap[s.sku_id].total_on_hand += s.on_hand || 0;
          stockMap[s.sku_id].total_reserved += s.reserved || 0;
        });

        // Filter to only those needing reorder
        result = result.filter(sku => {
          const stock = stockMap[sku.id] || { total_on_hand: 0, total_reserved: 0 };
          const available = stock.total_on_hand - stock.total_reserved;
          const threshold = sku.priority_reorder_qty || sku.reorder_point || 0;
          return available <= threshold;
        }).map(sku => ({
          ...sku,
          current_stock: stockMap[sku.id] || { total_on_hand: 0, total_reserved: 0 }
        }));
      }
    }

    res.json({
      success: true,
      count: result.length,
      priority_items: result
    });
  } catch (err) {
    console.error("Error in getPriorityItems:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch priority items",
      error: err.message 
    });
  }
};

// 📌 Get Imported Items summary
exports.getImportedItems = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data: skus, error } = await query(
      `SELECT * FROM skus WHERE company_id = $1 AND is_imported = true ORDER BY supplier_country ASC`,
      [companyId]
    );

    if (error) throw error;

    // Group by supplier country
    const byCountry = {};
    (skus || []).forEach(sku => {
      const country = sku.supplier_country || 'Unknown';
      if (!byCountry[country]) {
        byCountry[country] = [];
      }
      byCountry[country].push(sku);
    });

    res.json({
      success: true,
      count: (skus || []).length,
      imported_items: skus || [],
      by_country: byCountry
    });
  } catch (err) {
    console.error("Error in getImportedItems:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch imported items",
      error: err.message 
    });
  }
};

// 📌 Get SKU image file
exports.getSkuImage = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: sku, error } = await queryOne(
      'SELECT image_file_name FROM skus WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error || !sku?.image_file_name) {
      return res.status(404).json({
        success: false,
        message: 'SKU image not found'
      });
    }

    const filePath = resolveSkuImagePath(companyId, sku.image_file_name);
    if (!filePath) {
      return res.status(404).json({
        success: false,
        message: 'SKU image file not found'
      });
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error('Error in getSkuImage:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch SKU image',
      error: err.message
    });
  }
};

// 📌 Delete SKU image only
exports.deleteSkuImage = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { id } = req.params;
    const effectiveTierLevel = tierLevel === 11 ? 1 : tierLevel;

    if (effectiveTierLevel > 2 && tierLevel !== 6) {
      return res.status(403).json({
        success: false,
        message: 'Only Tier 1, Tier 2, and warehouse users can update SKU images'
      });
    }

    const { data: sku, error: fetchError } = await queryOne(
      'SELECT image_file_name FROM skus WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (fetchError || !sku) {
      return res.status(404).json({
        success: false,
        message: 'SKU not found'
      });
    }

    if (sku.image_file_name) {
      deleteSkuImageFile(companyId, sku.image_file_name);
    }

    const { data, error } = await updateOne(
      'skus',
      { image_file_name: null },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: 'SKU image removed successfully',
      sku: data
    });
  } catch (err) {
    console.error('Error in deleteSkuImage:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to remove SKU image',
      error: err.message
    });
  }
};
