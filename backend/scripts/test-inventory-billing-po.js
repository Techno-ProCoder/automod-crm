// Isolated inventory, purchase order and invoice/payment integration checks.
const pool = require('../db');
const { generateToken } = require('../utils/auth');

const baseUrl = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
let companyId, locationId, userId, billingUserId, customerId, vendorId, skuId, stockId, invoiceId, poId;
let token, billingToken;
let checks = 0;

function assert(ok, label, detail = '') {
  if (!ok) throw new Error(`FAIL ${label}${detail ? ` (${detail})` : ''}`);
  checks += 1;
  console.log(`PASS ${label}`);
}

async function request(route, method = 'GET', body, authToken = token) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: { Authorization: `Bearer ${authToken}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { response, data };
}

async function main() {
  const company = await pool.query('INSERT INTO public.companies (name) VALUES ($1) RETURNING id', [`Codex inventory billing ${suffix}`]);
  companyId = company.rows[0].id;
  const location = await pool.query(`INSERT INTO public.locations (company_id,name,time_zone,is_warehouse) VALUES ($1,$2,'Asia/Kolkata',true) RETURNING id`, [companyId, `Codex warehouse ${suffix}`]);
  locationId = location.rows[0].id;
  const user = await pool.query(`INSERT INTO public.users (company_id,name,email,phone,tier_level,status,franchise_location_id) VALUES ($1,$2,$3,$4,6,'active',$5) RETURNING id`, [companyId, 'Codex Warehouse Tester', `codex-warehouse-${suffix}@example.invalid`, '5550177011', locationId]);
  userId = user.rows[0].id;
  token = generateToken(userId, `codex-warehouse-${suffix}@example.invalid`, 6, '30m');
  const billingUser = await pool.query(`INSERT INTO public.users (company_id,name,email,phone,tier_level,status,franchise_location_id) VALUES ($1,$2,$3,$4,1,'active',$5) RETURNING id`, [companyId, 'Codex Billing Tester', `codex-billing-${suffix}@example.invalid`, '5550177013', locationId]);
  billingUserId = billingUser.rows[0].id;
  billingToken = generateToken(billingUserId, `codex-billing-${suffix}@example.invalid`, 1, '30m');
  const customer = await pool.query(`INSERT INTO public.customers (company_id,location_id,name,phone) VALUES ($1,$2,$3,$4) RETURNING id`, [companyId, locationId, `Codex Billing Customer ${suffix}`, '5550177012']);
  customerId = customer.rows[0].id;

  const vendorCreate = await request('/api/tier6/vendors', 'POST', { name: `Codex Vendor ${suffix}`, email: `vendor-${suffix}@example.invalid` });
  assert(vendorCreate.response.status === 201 && vendorCreate.data?.vendor?.id, 'POST tier 6 vendor', JSON.stringify(vendorCreate.data));
  vendorId = vendorCreate.data.vendor.id;

  const skuCreate = await request('/api/tier6/skus', 'POST', { name: `Codex test SKU ${suffix}`, category: 'other', cost: 4.5, tax_rate: 0 });
  assert(skuCreate.response.status === 201 && skuCreate.data?.sku?.id, 'POST tier 6 SKU', JSON.stringify(skuCreate.data));
  skuId = skuCreate.data.sku.id;
  const skuList = await request('/api/tier6/skus');
  assert(skuList.response.status === 200 && skuList.data?.skus?.some((item) => item.id === skuId), 'GET tier 6 SKUs');

  const stockInit = await request('/api/tier6/stock/initialize', 'POST', { sku_id: skuId, location_id: locationId, on_hand: 10 });
  assert(stockInit.response.status === 201 && Number(stockInit.data?.stock?.on_hand) === 10, 'POST initialize stock', JSON.stringify(stockInit.data));
  stockId = stockInit.data.stock.id;
  const stockPatch = await request(`/api/tier6/stock/${stockId}`, 'PATCH', { on_hand: 12, reason: 'integration_test', notes: 'fixture only' });
  assert(stockPatch.response.status === 200 && Number(stockPatch.data?.stock?.on_hand) === 12, 'PATCH stock adjustment', JSON.stringify(stockPatch.data));
  const stockList = await request('/api/tier6/stock');
  assert(stockList.response.status === 200 && stockList.data?.stock?.some((item) => item.id === stockId), 'GET stock');
  const deduction = await pool.query('SELECT public.deduct_stock($1,$2,$3,$4) AS on_hand', [companyId, locationId, skuId, 3]);
  assert(Number(deduction.rows[0].on_hand) === 9, 'Atomic stock deduction function');

  const poCreate = await request('/api/tier6/purchase-orders', 'POST', { vendor_id: vendorId, notes: 'Isolated test PO', items: [{ sku_id: skuId, qty: 2, unit_cost: 4.5 }] });
  assert(poCreate.response.status === 201 && poCreate.data?.purchaseOrder?.id, 'POST purchase order', JSON.stringify(poCreate.data));
  poId = poCreate.data.purchaseOrder.id;
  const poRead = await request(`/api/tier6/purchase-orders/${poId}`);
  assert(poRead.response.status === 200 && poRead.data?.purchaseOrder?.items?.length === 1, 'GET purchase order detail');
  const poUpdate = await request(`/api/tier6/purchase-orders/${poId}`, 'PUT', { notes: 'Updated isolated test PO', items: [{ sku_id: skuId, qty: 3, unit_cost: 4.5 }] });
  assert(poUpdate.response.status === 200, 'PUT draft purchase order', JSON.stringify(poUpdate.data));
  const poSubmit = await request(`/api/tier6/purchase-orders/${poId}/submit`, 'POST', {});
  assert([200, 201].includes(poSubmit.response.status), 'POST submit purchase order', JSON.stringify(poSubmit.data));

  const warehouseDenied = await request('/api/tier1/invoices', 'POST', { location_id: locationId, customer_id: customerId, subtotal: 100, tax: 0, total: 100, status: 'draft' });
  assert(warehouseDenied.response.status === 403, 'Tier 6 cannot create tier 1 invoices');
  const invoiceCreate = await request('/api/tier1/invoices', 'POST', { location_id: locationId, customer_id: customerId, subtotal: 100, tax: 0, total: 100, status: 'draft' }, billingToken);
  assert(invoiceCreate.response.status === 201 && invoiceCreate.data?.invoice?.invoice_number, 'POST invoice with generated number', JSON.stringify(invoiceCreate.data));
  invoiceId = invoiceCreate.data.invoice.id;
  const invoiceRead = await request(`/api/tier1/invoices/${invoiceId}`, 'GET', undefined, billingToken);
  assert(invoiceRead.response.status === 200 && invoiceRead.data?.invoice?.invoice_number, 'GET invoice detail');
  const invoiceUpdate = await request(`/api/tier1/invoices/${invoiceId}`, 'PATCH', { status: 'pending', total: 100 }, billingToken);
  assert(invoiceUpdate.response.status === 200, 'PATCH invoice', JSON.stringify(invoiceUpdate.data));
  const payment = await pool.query(`INSERT INTO public.payments (company_id,invoice_id,provider,method,amount,txn_ref) VALUES ($1,$2,'manual','cash',25,$3) RETURNING id`, [companyId, invoiceId, `codex-${suffix}`]);
  assert(payment.rows.length === 1, 'Create fixture payment row');
  const paidInvoice = await request(`/api/tier1/invoices/${invoiceId}`, 'GET', undefined, billingToken);
  assert(paidInvoice.response.status === 200 && Number(paidInvoice.data?.invoice?.totalPaid) === 25 && Number(paidInvoice.data?.invoice?.balanceDue) === 75, 'GET invoice reflects payment balance', JSON.stringify(paidInvoice.data));
  const invoiceDelete = await request(`/api/tier1/invoices/${invoiceId}`, 'DELETE', undefined, billingToken);
  assert(invoiceDelete.response.status === 200, 'DELETE fixture invoice', JSON.stringify(invoiceDelete.data));
  invoiceId = null;

  console.log(`Inventory, PO and billing integration passed (${checks} checks).`);
}

main().catch((error) => {
  console.error(`Inventory, PO and billing integration failed: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => {
  try {
    if (invoiceId) await pool.query('DELETE FROM public.payments WHERE invoice_id = $1', [invoiceId]);
    if (poId) {
      await pool.query('DELETE FROM public.goods_receipts WHERE po_id = $1', [poId]);
      await pool.query('DELETE FROM public.po_items WHERE po_id = $1', [poId]);
      await pool.query('DELETE FROM public.purchase_orders WHERE id = $1', [poId]);
    }
    if (companyId) {
      await pool.query('DELETE FROM public.stock_txns WHERE company_id = $1', [companyId]);
      await pool.query('DELETE FROM public.invoices WHERE company_id = $1', [companyId]);
      await pool.query('DELETE FROM public.stock WHERE company_id = $1', [companyId]);
      await pool.query('DELETE FROM public.skus WHERE company_id = $1', [companyId]);
      await pool.query('DELETE FROM public.vendors WHERE company_id = $1', [companyId]);
      if (customerId) await pool.query('DELETE FROM public.customers WHERE id = $1', [customerId]);
      if (userId) await pool.query('DELETE FROM public.users WHERE id = $1', [userId]);
      if (billingUserId) await pool.query('DELETE FROM public.users WHERE id = $1', [billingUserId]);
      await pool.query('DELETE FROM public.companies WHERE id = $1', [companyId]);
    }
  } catch (error) {
    console.error(`Fixture cleanup failed: ${error.message}`);
    process.exitCode = 1;
  }
  await pool.end();
});
