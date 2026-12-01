export const UNITS_OF_PROCUREMENT = [
  { value: 'pieces', label: 'Absolute Pieces' },
  { value: 'litre', label: 'Litre' },
  { value: 'kilogram', label: 'Kilogram' },
  { value: 'gram', label: 'Gram' },
  { value: 'feet', label: 'Feet' },
  { value: 'meter', label: 'Meter' },
  { value: 'centimeter', label: 'Centimeter' },
  { value: 'milliliter', label: 'Milliliter' },
  { value: 'box', label: 'Box' },
  { value: 'pack', label: 'Pack' },
  { value: 'set', label: 'Set' },
  { value: 'pair', label: 'Pair' },
  { value: 'dozen', label: 'Dozen' },
  { value: 'roll', label: 'Roll' },
  { value: 'sheet', label: 'Sheet' },
  { value: 'bundle', label: 'Bundle' },
  { value: 'other', label: 'Other' },
];

export const PER_UNIT_UOMS = [
  { value: 'litre', label: 'Litre' },
  { value: 'kilogram', label: 'Kilogram' },
  { value: 'gram', label: 'Gram' },
  { value: 'feet', label: 'Feet' },
  { value: 'meter', label: 'Meter' },
  { value: 'centimeter', label: 'Centimeter' },
  { value: 'milliliter', label: 'Milliliter' },
  { value: 'pieces', label: 'Pieces' },
];

const VOLUME_UOMS = new Set(['litre', 'milliliter']);
const WEIGHT_UOMS = new Set(['kilogram', 'gram']);
const LENGTH_UOMS = new Set(['feet', 'meter', 'centimeter']);

/** Returns 'volume' | 'weight' | 'length' | null based on per-unit UoM. */
export function getPerUnitMeasurementType(uom) {
  if (!uom) return null;
  const normalized = String(uom).toLowerCase().trim();
  if (VOLUME_UOMS.has(normalized)) return 'volume';
  if (WEIGHT_UOMS.has(normalized)) return 'weight';
  if (LENGTH_UOMS.has(normalized)) return 'length';
  return null;
}

/** Infer measurement type when UoM is unset (e.g. edit form with legacy data). */
export function inferPerUnitMeasurementType(skuOrForm) {
  const uom = skuOrForm?.per_unit_uom;
  const fromUom = getPerUnitMeasurementType(uom);
  if (fromUom) return fromUom;
  if (skuOrForm?.volume_per_unit != null && skuOrForm.volume_per_unit !== '') return 'volume';
  if (skuOrForm?.weight_per_unit != null && skuOrForm.weight_per_unit !== '') return 'weight';
  if (skuOrForm?.length_per_unit != null && skuOrForm.length_per_unit !== '') return 'length';
  return null;
}

export function applyPerUnitUomChange(formData, uom) {
  const type = getPerUnitMeasurementType(uom);
  return {
    ...formData,
    per_unit_uom: uom,
    volume_per_unit: type === 'volume' ? formData.volume_per_unit : null,
    weight_per_unit: type === 'weight' ? formData.weight_per_unit : null,
    length_per_unit: type === 'length' ? formData.length_per_unit : null,
  };
}

export function formatUnitLabel(value) {
  if (!value) return '—';
  const found = UNITS_OF_PROCUREMENT.find((u) => u.value === value);
  return found ? found.label : String(value).replace(/_/g, ' ');
}

export function resolveSkuPerUnitConversion(sku) {
  if (!sku) return null;
  const volume = parseFloat(sku.volume_per_unit);
  if (Number.isFinite(volume) && volume > 0) {
    return { value: volume, uom: sku.per_unit_uom || 'litre', type: 'volume' };
  }
  const weight = parseFloat(sku.weight_per_unit);
  if (Number.isFinite(weight) && weight > 0) {
    return { value: weight, uom: sku.per_unit_uom || 'kilogram', type: 'weight' };
  }
  const length = parseFloat(sku.length_per_unit);
  if (Number.isFinite(length) && length > 0) {
    return { value: length, uom: sku.per_unit_uom || 'feet', type: 'length' };
  }
  return null;
}

export function formatPerUnitConversionLine(sku, qty) {
  const perUnit = resolveSkuPerUnitConversion(sku);
  const q = parseFloat(qty);
  if (!perUnit || !Number.isFinite(q) || q <= 0) return null;
  const total = Math.round(q * perUnit.value * 100) / 100;
  const uomLabel = formatUnitLabel(perUnit.uom);
  return `${q} × ${perUnit.value} ${uomLabel}/unit = ${total} ${uomLabel}`;
}

export function parseDecimalQty(value, fallback = 0) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

export function getPerUnitPayload(sku, item = {}) {
  const fromItem = parseFloat(item.per_unit_conversion);
  if (Number.isFinite(fromItem) && fromItem > 0) {
    return {
      per_unit_conversion: fromItem,
      per_unit_conversion_uom: item.per_unit_conversion_uom || sku?.per_unit_uom || 'pieces',
    };
  }
  const perUnit = resolveSkuPerUnitConversion(sku);
  if (!perUnit) return null;
  return {
    per_unit_conversion: perUnit.value,
    per_unit_conversion_uom: sku?.per_unit_uom || perUnit.uom,
  };
}
