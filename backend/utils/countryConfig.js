/**
 * Unified Country Configuration (Backend)
 * Currency symbols, phone dial codes, number formats.
 * Mirrors the frontend countryConfig.js for consistency.
 */

const COUNTRY_DATA = {
  IN: { code: "IN", dialCode: "+91", currency: "INR", currencySymbol: "₹", locale: "en-IN" },
  US: { code: "US", dialCode: "+1",  currency: "USD", currencySymbol: "$",  locale: "en-US" },
  GB: { code: "GB", dialCode: "+44", currency: "GBP", currencySymbol: "£",  locale: "en-GB" },
  CA: { code: "CA", dialCode: "+1",  currency: "CAD", currencySymbol: "C$", locale: "en-CA" },
  AU: { code: "AU", dialCode: "+61", currency: "AUD", currencySymbol: "A$", locale: "en-AU" },
  AE: { code: "AE", dialCode: "+971",currency: "AED", currencySymbol: "د.إ",locale: "ar-AE" },
  SG: { code: "SG", dialCode: "+65", currency: "SGD", currencySymbol: "S$", locale: "en-SG" },
  DE: { code: "DE", dialCode: "+49", currency: "EUR", currencySymbol: "€",  locale: "de-DE" },
  FR: { code: "FR", dialCode: "+33", currency: "EUR", currencySymbol: "€",  locale: "fr-FR" },
  JP: { code: "JP", dialCode: "+81", currency: "JPY", currencySymbol: "¥",  locale: "ja-JP" },
  CN: { code: "CN", dialCode: "+86", currency: "CNY", currencySymbol: "¥",  locale: "zh-CN" },
  BR: { code: "BR", dialCode: "+55", currency: "BRL", currencySymbol: "R$", locale: "pt-BR" },
  ZA: { code: "ZA", dialCode: "+27", currency: "ZAR", currencySymbol: "R",  locale: "en-ZA" },
  SA: { code: "SA", dialCode: "+966",currency: "SAR", currencySymbol: "﷼",  locale: "ar-SA" },
  NZ: { code: "NZ", dialCode: "+64", currency: "NZD", currencySymbol: "NZ$",locale: "en-NZ" },
  MX: { code: "MX", dialCode: "+52", currency: "MXN", currencySymbol: "MX$",locale: "es-MX" },
};

const CURRENCY_TO_COUNTRY = {};
Object.values(COUNTRY_DATA).forEach((c) => {
  if (!CURRENCY_TO_COUNTRY[c.currency]) CURRENCY_TO_COUNTRY[c.currency] = c.code;
});

function getCountryByCode(countryCode) {
  return COUNTRY_DATA[countryCode] || COUNTRY_DATA.US;
}

function getCountryByCurrency(currencyCode) {
  const cc = CURRENCY_TO_COUNTRY[currencyCode];
  return cc ? COUNTRY_DATA[cc] : COUNTRY_DATA.US;
}

function formatCurrency(amount, currencyCode = "INR", opts = {}) {
  const country = getCountryByCurrency(currencyCode);
  try {
    return new Intl.NumberFormat(country.locale, {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      ...opts,
    }).format(amount || 0);
  } catch {
    return `${country.currencySymbol}${(amount || 0).toFixed(2)}`;
  }
}

function getCurrencySymbol(currencyCode = "INR") {
  const country = getCountryByCurrency(currencyCode);
  return country.currencySymbol;
}

/**
 * Amounts for PDFKit standard fonts (Helvetica): avoid Unicode currency glyphs
 * (e.g. ₹, →) that map incorrectly. Uses ASCII prefixes and en-IN digit grouping.
 */
function formatCurrencyPdfSafe(amount, currencyCode = "INR") {
  const n = Number(amount) || 0;
  const num = n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cc = currencyCode || "INR";
  if (cc === "INR") return `Rs. ${num}`;
  if (cc === "USD") return `$${num}`;
  if (cc === "GBP") return `GBP ${num}`;
  if (cc === "EUR") return `EUR ${num}`;
  if (cc === "AUD") return `AUD ${num}`;
  if (cc === "CAD") return `CAD ${num}`;
  if (cc === "SGD") return `SGD ${num}`;
  if (cc === "AED") return `AED ${num}`;
  if (cc === "JPY") return `JPY ${Math.round(n).toLocaleString("en-IN")}`;
  return `${cc} ${num}`;
}

module.exports = {
  COUNTRY_DATA,
  getCountryByCode,
  getCountryByCurrency,
  formatCurrency,
  getCurrencySymbol,
  formatCurrencyPdfSafe,
};
