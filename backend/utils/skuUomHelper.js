const VALID_UNITS_OF_PROCUREMENT = [
  'pieces', 'litre', 'kilogram', 'gram', 'feet', 'meter',
  'centimeter', 'milliliter', 'box', 'pack', 'set',
  'pair', 'dozen', 'roll', 'sheet', 'bundle', 'other',
];

const VALID_PER_UNIT_UOMS = [
  'litre', 'kilogram', 'gram', 'feet', 'meter', 'centimeter', 'milliliter', 'pieces',
];

function normalizeUnitOfProcurement(value) {
  if (!value || typeof value !== 'string') return 'pieces';
  const normalized = value.toLowerCase().trim().replace(/\s+/g, '_');
  return VALID_UNITS_OF_PROCUREMENT.includes(normalized) ? normalized : 'pieces';
}

function normalizePerUnitUom(value) {
  if (!value || typeof value !== 'string') return null;
  const normalized = value.toLowerCase().trim().replace(/\s+/g, '_');
  return VALID_PER_UNIT_UOMS.includes(normalized) ? normalized : null;
}

function parseOptionalNumeric(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function inferPerUnitUomFromSku(sku) {
  if (sku?.per_unit_uom) return normalizePerUnitUom(sku.per_unit_uom);
  if (sku?.volume_per_unit != null) return 'litre';
  if (sku?.weight_per_unit != null) return 'kilogram';
  if (sku?.length_per_unit != null) return 'feet';
  return normalizePerUnitUom(sku?.unit_of_procurement) || 'pieces';
}

function resolvePerUnitConversion(sku, item = {}) {
  const fromItem = parseOptionalNumeric(item.per_unit_conversion);
  if (fromItem != null && fromItem > 0) {
    return {
      per_unit_conversion: fromItem,
      per_unit_conversion_uom:
        normalizePerUnitUom(item.per_unit_conversion_uom) ||
        inferPerUnitUomFromSku(sku),
    };
  }

  const skuCandidates = [
    { value: parseOptionalNumeric(sku?.volume_per_unit), uom: 'litre' },
    { value: parseOptionalNumeric(sku?.weight_per_unit), uom: 'kilogram' },
    { value: parseOptionalNumeric(sku?.length_per_unit), uom: 'feet' },
  ];
  const match = skuCandidates.find((c) => c.value != null && c.value > 0);
  if (match) {
    return {
      per_unit_conversion: match.value,
      per_unit_conversion_uom: inferPerUnitUomFromSku(sku) || match.uom,
    };
  }

  return null;
}

function buildPerUnitConversionFields(resolved) {
  if (!resolved || resolved.per_unit_conversion == null || resolved.per_unit_conversion <= 0) {
    return {};
  }
  return {
    per_unit_conversion: resolved.per_unit_conversion,
    per_unit_conversion_uom: resolved.per_unit_conversion_uom,
  };
}

function validatePerUnitConversionForProcessing(sku, item) {
  const resolved = resolvePerUnitConversion(sku, item);
  return { valid: true, ...buildPerUnitConversionFields(resolved) };
}

function buildSkuUomPayload(body) {
  const payload = {};
  if (body.unit_of_procurement !== undefined) {
    payload.unit_of_procurement = normalizeUnitOfProcurement(body.unit_of_procurement);
  }
  if (body.volume_per_unit !== undefined) {
    payload.volume_per_unit = parseOptionalNumeric(body.volume_per_unit);
  }
  if (body.weight_per_unit !== undefined) {
    payload.weight_per_unit = parseOptionalNumeric(body.weight_per_unit);
  }
  if (body.length_per_unit !== undefined) {
    payload.length_per_unit = parseOptionalNumeric(body.length_per_unit);
  }
  if (body.per_unit_uom !== undefined) {
    payload.per_unit_uom = normalizePerUnitUom(body.per_unit_uom);
  }
  return payload;
}

module.exports = {
  VALID_UNITS_OF_PROCUREMENT,
  VALID_PER_UNIT_UOMS,
  normalizeUnitOfProcurement,
  normalizePerUnitUom,
  parseOptionalNumeric,
  inferPerUnitUomFromSku,
  resolvePerUnitConversion,
  buildPerUnitConversionFields,
  validatePerUnitConversionForProcessing,
  buildSkuUomPayload,
};
