/**
 * Per-line discount pricing (% or flat amount). Used by PO and branch/internal orders.
 */

function normalizeDiscountType(type) {
  return String(type || 'percent').toLowerCase() === 'flat' ? 'flat' : 'percent';
}

function resolveLineDiscount(item, skuDiscountMap = {}) {
  const type = normalizeDiscountType(item?.discount_type);
  if (item?.discount_value !== undefined && item?.discount_value !== null && item?.discount_value !== '') {
    const value = Math.max(0, Number(item.discount_value) || 0);
    return {
      type,
      value: type === 'percent' ? Math.min(100, value) : value,
    };
  }
  if (item?.discount_percent !== undefined && item?.discount_percent !== null && item?.discount_percent !== '') {
    const pct = Math.min(100, Math.max(0, parseFloat(item.discount_percent) || 0));
    return { type: 'percent', value: pct };
  }
  const skuPct = Math.min(100, Math.max(0, Number(skuDiscountMap[item?.sku_id]) || 0));
  return { type: 'percent', value: skuPct };
}

function calcLineDiscountAmount(lineBefore, discountType, discountValue) {
  const before = Number(lineBefore) || 0;
  const val = Math.max(0, Number(discountValue) || 0);
  if (normalizeDiscountType(discountType) === 'flat') {
    return Math.min(Math.round(val * 100) / 100, before);
  }
  const pct = Math.min(100, val);
  return Math.round(before * (pct / 100) * 100) / 100;
}

function calcLinePricingWithDiscount({
  qty,
  unitCost,
  discountType,
  discountValue,
  taxRatePct,
  isCashPayment = false,
}) {
  const lineBefore = (Number(qty) || 0) * (Number(unitCost) || 0);
  const type = normalizeDiscountType(discountType);
  const value = type === 'percent'
    ? Math.min(100, Math.max(0, Number(discountValue) || 0))
    : Math.max(0, Number(discountValue) || 0);
  const discountAmt = calcLineDiscountAmount(lineBefore, type, value);
  const lineAfterDiscount = lineBefore - discountAmt;
  const taxRate = isCashPayment ? 0 : (Number(taxRatePct) || 0);
  const taxAmt = isCashPayment ? 0 : Math.round(lineAfterDiscount * (taxRate / 100) * 100) / 100;
  const lineTotal = lineAfterDiscount + taxAmt;
  return {
    lineBefore,
    discountAmt,
    lineAfterDiscount,
    taxAmt,
    lineTotal,
    discountType: type,
    discountValue: value,
  };
}

function lineDiscountDbFields(item, skuDiscountMap = {}) {
  const { type, value } = resolveLineDiscount(item, skuDiscountMap);
  return {
    discount_type: type,
    discount_value: value,
    discount_percent: type === 'percent' ? value : 0,
  };
}

module.exports = {
  normalizeDiscountType,
  resolveLineDiscount,
  calcLineDiscountAmount,
  calcLinePricingWithDiscount,
  lineDiscountDbFields,
};
