/** Per-line discount pricing (% or flat). Shared by Tier 6 branch orders and POs. */

export function normalizeDiscountType(type) {
  return String(type || 'percent').toLowerCase() === 'flat' ? 'flat' : 'percent';
}

export function calcLineDiscountAmount(lineBefore, discountType, discountValue) {
  const before = Number(lineBefore) || 0;
  const val = Math.max(0, Number(discountValue) || 0);
  if (normalizeDiscountType(discountType) === 'flat') {
    return Math.min(Math.round(val * 100) / 100, before);
  }
  const pct = Math.min(100, val);
  return Math.round(before * (pct / 100) * 100) / 100;
}

export function calcLinePricingWithDiscount({
  qty,
  unitCost,
  discountType,
  discountValue,
  taxRatePct,
}) {
  const lineBefore = (Number(qty) || 0) * (Number(unitCost) || 0);
  const type = normalizeDiscountType(discountType);
  const value = type === 'percent'
    ? Math.min(100, Math.max(0, Number(discountValue) || 0))
    : Math.max(0, Number(discountValue) || 0);
  const discountAmt = calcLineDiscountAmount(lineBefore, type, value);
  const lineAfterDiscount = lineBefore - discountAmt;
  const taxRate = Number(taxRatePct) || 0;
  const taxAmt = Math.round(lineAfterDiscount * (taxRate / 100) * 100) / 100;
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

export function resolveLineDiscountFromSources({
  discountType,
  discountValue,
  discountPercent,
  skuDiscountPercent,
}) {
  if (discountType != null || discountValue != null) {
    const type = normalizeDiscountType(discountType);
    const raw = discountValue !== undefined && discountValue !== null && discountValue !== ''
      ? Number(discountValue) || 0
      : (discountPercent != null && discountPercent !== '' ? Number(discountPercent) || 0 : 0);
    return {
      type,
      value: type === 'percent' ? Math.min(100, Math.max(0, raw)) : Math.max(0, raw),
    };
  }
  if (discountPercent != null && discountPercent !== '') {
    return { type: 'percent', value: Math.min(100, Math.max(0, Number(discountPercent) || 0)) };
  }
  const skuPct = skuDiscountPercent != null ? Number(skuDiscountPercent) || 0 : 0;
  return { type: 'percent', value: Math.min(100, Math.max(0, skuPct)) };
}

export function formatLineDiscountLabel(type, value, formatMoney) {
  const v = Number(value) || 0;
  if (v <= 0) return '—';
  if (normalizeDiscountType(type) === 'flat') return formatMoney(v);
  return `${v}%`;
}
