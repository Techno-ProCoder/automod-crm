const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne, remove } = require('../../utils/pg');
const path = require('path');
const fs = require('fs');

const WAREHOUSE_BILL_EMBED = `
  wb.*,
  json_build_object('id', v.id, 'name', v.name) AS vendor,
  json_build_object('id', po.id, 'status', po.status, 'total', po.total) AS po,
  json_build_object('id', gr.id, 'received_at', gr.received_at) AS goods_receipt`;

const WAREHOUSE_BILL_FROM = `
  FROM warehouse_bills wb
  LEFT JOIN vendors v ON v.id = wb.vendor_id
  LEFT JOIN purchase_orders po ON po.id = wb.po_id
  LEFT JOIN goods_receipts gr ON gr.id = wb.goods_receipt_id`;

exports.getWarehouseBills = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { status, vendor_id, limit = 50, offset = 0 } = req.query;

    let sql = `SELECT ${WAREHOUSE_BILL_EMBED} ${WAREHOUSE_BILL_FROM}
      WHERE wb.location_id = $1 AND wb.company_id = $2`;
    const params = [locationId, companyId];
    let idx = 3;

    if (status) {
      sql += ` AND wb.status = $${idx++}`;
      params.push(status);
    }
    if (vendor_id) {
      sql += ` AND wb.vendor_id = $${idx++}`;
      params.push(vendor_id);
    }
    sql += ` ORDER BY wb.created_at DESC LIMIT $${idx++} OFFSET $${idx++}`;
    params.push(Number(limit), Number(offset));

    const { data: bills, error } = await query(sql, params);

    if (error) {
      if (error.code === '42P01') {
        return res.json({
          success: true,
          bills: [],
          count: 0,
          message: 'Warehouse bills table not yet created'
        });
      }
      throw error;
    }

    res.json({
      success: true,
      bills: bills || [],
      count: bills?.length || 0
    });
  } catch (error) {
    console.error('Error fetching warehouse bills:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch warehouse bills',
      error: error.message
    });
  }
};

exports.getWarehouseBillById = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { data: bill, error } = await queryOne(
      `SELECT wb.*,
        json_build_object('id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone) AS vendor,
        json_build_object(
          'id', po.id, 'status', po.status, 'total', po.total,
          'items', COALESCE(
            (SELECT json_agg(json_build_object(
              'id', pi.id, 'qty', pi.qty, 'unit_cost', pi.unit_cost,
              'sku', json_build_object('name', sk.name, 'code', sk.code)
            )) FROM po_items pi LEFT JOIN skus sk ON sk.id = pi.sku_id WHERE pi.po_id = po.id),
            '[]'::json
          )
        ) AS po,
        json_build_object('id', gr.id, 'received_at', gr.received_at, 'meta', gr.meta) AS goods_receipt
       FROM warehouse_bills wb
       LEFT JOIN vendors v ON v.id = wb.vendor_id
       LEFT JOIN purchase_orders po ON po.id = wb.po_id
       LEFT JOIN goods_receipts gr ON gr.id = wb.goods_receipt_id
       WHERE wb.id = $1 AND wb.location_id = $2 AND wb.company_id = $3`,
      [id, locationId, companyId]
    );

    if (error) throw error;

    if (!bill) {
      return res.status(404).json({
        success: false,
        message: 'Warehouse bill not found'
      });
    }

    res.json({
      success: true,
      bill
    });
  } catch (error) {
    console.error('Error fetching warehouse bill:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch warehouse bill',
      error: error.message
    });
  }
};

exports.uploadWarehouseBill = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const {
      vendor_id, po_id, goods_receipt_id, bill_number, bill_date,
      bill_amount, tax_amount, notes, file_name, original_file_name,
      file_path, file_size, mime_type
    } = req.body;

    if (!file_name || !file_path) {
      return res.status(400).json({
        success: false,
        message: 'File information is required'
      });
    }

    const total_amount = Number(bill_amount || 0) + Number(tax_amount || 0);

    const { data: bill, error } = await insert('warehouse_bills', {
      company_id: companyId,
      location_id: locationId,
      vendor_id: vendor_id || null,
      po_id: po_id || null,
      goods_receipt_id: goods_receipt_id || null,
      bill_number: bill_number || null,
      bill_date: bill_date || new Date().toISOString().split('T')[0],
      bill_amount: bill_amount || 0,
      tax_amount: tax_amount || 0,
      total_amount,
      file_name,
      original_file_name: original_file_name || file_name,
      file_path,
      file_size: file_size || 0,
      mime_type: mime_type || 'application/pdf',
      notes: notes || null,
      status: 'pending',
      uploaded_by: userId
    });

    if (error) throw error;

    await insert('user_activity_log', {
      company_id: companyId,
      location_id: locationId,
      user_id: userId,
      activity_type: 'CREATE',
      module: 'warehouse_bills',
      action: 'upload',
      record_id: bill.id,
      new_values: { bill_id: bill.id, bill_number, total_amount },
      tier_level: 6
    });

    res.status(201).json({
      success: true,
      message: 'Warehouse bill uploaded successfully',
      bill
    });
  } catch (error) {
    console.error('Error uploading warehouse bill:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload warehouse bill',
      error: error.message
    });
  }
};

exports.updateWarehouseBill = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;
    const { vendor_id, bill_number, bill_date, bill_amount, tax_amount, notes } = req.body;

    const { data: currentBill, error: fetchError } = await queryOne(
      `SELECT * FROM warehouse_bills WHERE id = $1 AND location_id = $2 AND company_id = $3`,
      [id, locationId, companyId]
    );

    if (fetchError || !currentBill) {
      return res.status(404).json({
        success: false,
        message: 'Warehouse bill not found'
      });
    }

    if (currentBill.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Only pending bills can be updated'
      });
    }

    const updateData = { updated_at: new Date().toISOString() };
    if (vendor_id !== undefined) updateData.vendor_id = vendor_id;
    if (bill_number !== undefined) updateData.bill_number = bill_number;
    if (bill_date !== undefined) updateData.bill_date = bill_date;
    if (bill_amount !== undefined) updateData.bill_amount = bill_amount;
    if (tax_amount !== undefined) updateData.tax_amount = tax_amount;
    if (notes !== undefined) updateData.notes = notes;

    if (bill_amount !== undefined || tax_amount !== undefined) {
      updateData.total_amount =
        Number(bill_amount ?? currentBill.bill_amount) +
        Number(tax_amount ?? currentBill.tax_amount);
    }

    const { data: bill, error } = await updateOne(
      'warehouse_bills',
      updateData,
      'id = $1',
      [id]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: 'Warehouse bill updated successfully',
      bill
    });
  } catch (error) {
    console.error('Error updating warehouse bill:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update warehouse bill',
      error: error.message
    });
  }
};

exports.deleteWarehouseBill = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;

    const { data: bill, error: fetchError } = await queryOne(
      `SELECT * FROM warehouse_bills WHERE id = $1 AND location_id = $2 AND company_id = $3`,
      [id, locationId, companyId]
    );

    if (fetchError || !bill) {
      return res.status(404).json({
        success: false,
        message: 'Warehouse bill not found'
      });
    }

    if (bill.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Only pending bills can be deleted'
      });
    }

    const { error } = await remove('warehouse_bills', 'id = $1', [id]);
    if (error) throw error;

    await insert('user_activity_log', {
      company_id: companyId,
      location_id: locationId,
      user_id: userId,
      activity_type: 'DELETE',
      module: 'warehouse_bills',
      action: 'delete',
      record_id: id,
      old_values: { bill_id: bill.id, bill_number: bill.bill_number },
      tier_level: 6
    });

    res.json({
      success: true,
      message: 'Warehouse bill deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting warehouse bill:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete warehouse bill',
      error: error.message
    });
  }
};

exports.getBillStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { data: bills, error } = await query(
      `SELECT id, status, total_amount FROM warehouse_bills
       WHERE location_id = $1 AND company_id = $2`,
      [locationId, companyId]
    );

    if (error) {
      if (error.code === '42P01') {
        return res.json({
          success: true,
          stats: { pending: 0, verified: 0, processed: 0, rejected: 0, totalValue: 0 }
        });
      }
      throw error;
    }

    const stats = { pending: 0, verified: 0, processed: 0, rejected: 0, totalValue: 0 };

    bills?.forEach(bill => {
      if (stats[bill.status] !== undefined) stats[bill.status]++;
      if (bill.status !== 'rejected') stats.totalValue += Number(bill.total_amount || 0);
    });

    res.json({ success: true, stats });
  } catch (error) {
    console.error('Error fetching bill stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch bill statistics',
      error: error.message
    });
  }
};
