/**
 * Unified Country Configuration
 * Currency symbols, phone dial codes, number formats, and flag emojis.
 * Used across the entire app for consistent currency display and phone formatting.
 */

const COUNTRY_DATA = {
  IN: {
    code: "IN",
    name: "India",
    shortName: "IND",
    flag: "🇮🇳",
    dialCode: "+91",
    phoneLength: 10,
    phonePlaceholder: "9876543210",
    phoneFormat: /^\d{10}$/,
    currency: "INR",
    currencySymbol: "₹",
    currencyName: "Indian Rupee",
    locale: "en-IN",
  },
  US: {
    code: "US",
    name: "United States",
    shortName: "USA",
    flag: "🇺🇸",
    dialCode: "+1",
    phoneLength: 10,
    phonePlaceholder: "2025551234",
    phoneFormat: /^\d{10}$/,
    currency: "USD",
    currencySymbol: "$",
    currencyName: "US Dollar",
    locale: "en-US",
  },
  GB: {
    code: "GB",
    name: "United Kingdom",
    shortName: "UK",
    flag: "🇬🇧",
    dialCode: "+44",
    phoneLength: 10,
    phonePlaceholder: "7911123456",
    phoneFormat: /^\d{10,11}$/,
    currency: "GBP",
    currencySymbol: "£",
    currencyName: "British Pound",
    locale: "en-GB",
  },
  CA: {
    code: "CA",
    name: "Canada",
    shortName: "CAN",
    flag: "🇨🇦",
    dialCode: "+1",
    phoneLength: 10,
    phonePlaceholder: "6135551234",
    phoneFormat: /^\d{10}$/,
    currency: "CAD",
    currencySymbol: "C$",
    currencyName: "Canadian Dollar",
    locale: "en-CA",
  },
  AU: {
    code: "AU",
    name: "Australia",
    shortName: "AUS",
    flag: "🇦🇺",
    dialCode: "+61",
    phoneLength: 9,
    phonePlaceholder: "412345678",
    phoneFormat: /^\d{9,10}$/,
    currency: "AUD",
    currencySymbol: "A$",
    currencyName: "Australian Dollar",
    locale: "en-AU",
  },
  AE: {
    code: "AE",
    name: "UAE",
    shortName: "UAE",
    flag: "🇦🇪",
    dialCode: "+971",
    phoneLength: 9,
    phonePlaceholder: "501234567",
    phoneFormat: /^\d{9}$/,
    currency: "AED",
    currencySymbol: "د.إ",
    currencyName: "UAE Dirham",
    locale: "ar-AE",
  },
  SG: {
    code: "SG",
    name: "Singapore",
    shortName: "SG",
    flag: "🇸🇬",
    dialCode: "+65",
    phoneLength: 8,
    phonePlaceholder: "91234567",
    phoneFormat: /^\d{8}$/,
    currency: "SGD",
    currencySymbol: "S$",
    currencyName: "Singapore Dollar",
    locale: "en-SG",
  },
  DE: {
    code: "DE",
    name: "Germany",
    shortName: "GER",
    flag: "🇩🇪",
    dialCode: "+49",
    phoneLength: 11,
    phonePlaceholder: "15112345678",
    phoneFormat: /^\d{10,11}$/,
    currency: "EUR",
    currencySymbol: "€",
    currencyName: "Euro",
    locale: "de-DE",
  },
  FR: {
    code: "FR",
    name: "France",
    shortName: "FRA",
    flag: "🇫🇷",
    dialCode: "+33",
    phoneLength: 9,
    phonePlaceholder: "612345678",
    phoneFormat: /^\d{9}$/,
    currency: "EUR",
    currencySymbol: "€",
    currencyName: "Euro",
    locale: "fr-FR",
  },
  JP: {
    code: "JP",
    name: "Japan",
    shortName: "JPN",
    flag: "🇯🇵",
    dialCode: "+81",
    phoneLength: 10,
    phonePlaceholder: "9012345678",
    phoneFormat: /^\d{10,11}$/,
    currency: "JPY",
    currencySymbol: "¥",
    currencyName: "Japanese Yen",
    locale: "ja-JP",
  },
  CN: {
    code: "CN",
    name: "China",
    shortName: "CHN",
    flag: "🇨🇳",
    dialCode: "+86",
    phoneLength: 11,
    phonePlaceholder: "13912345678",
    phoneFormat: /^\d{11}$/,
    currency: "CNY",
    currencySymbol: "¥",
    currencyName: "Chinese Yuan",
    locale: "zh-CN",
  },
  BR: {
    code: "BR",
    name: "Brazil",
    shortName: "BRA",
    flag: "🇧🇷",
    dialCode: "+55",
    phoneLength: 11,
    phonePlaceholder: "11987654321",
    phoneFormat: /^\d{10,11}$/,
    currency: "BRL",
    currencySymbol: "R$",
    currencyName: "Brazilian Real",
    locale: "pt-BR",
  },
  ZA: {
    code: "ZA",
    name: "South Africa",
    shortName: "SA",
    flag: "🇿🇦",
    dialCode: "+27",
    phoneLength: 9,
    phonePlaceholder: "821234567",
    phoneFormat: /^\d{9}$/,
    currency: "ZAR",
    currencySymbol: "R",
    currencyName: "South African Rand",
    locale: "en-ZA",
  },
  SA: {
    code: "SA",
    name: "Saudi Arabia",
    shortName: "KSA",
    flag: "🇸🇦",
    dialCode: "+966",
    phoneLength: 9,
    phonePlaceholder: "512345678",
    phoneFormat: /^\d{9}$/,
    currency: "SAR",
    currencySymbol: "﷼",
    currencyName: "Saudi Riyal",
    locale: "ar-SA",
  },
  NZ: {
    code: "NZ",
    name: "New Zealand",
    shortName: "NZ",
    flag: "🇳🇿",
    dialCode: "+64",
    phoneLength: 9,
    phonePlaceholder: "211234567",
    phoneFormat: /^\d{8,10}$/,
    currency: "NZD",
    currencySymbol: "NZ$",
    currencyName: "New Zealand Dollar",
    locale: "en-NZ",
  },
  MX: {
    code: "MX",
    name: "Mexico",
    shortName: "MEX",
    flag: "🇲🇽",
    dialCode: "+52",
    phoneLength: 10,
    phonePlaceholder: "5512345678",
    phoneFormat: /^\d{10}$/,
    currency: "MXN",
    currencySymbol: "MX$",
    currencyName: "Mexican Peso",
    locale: "es-MX",
  },
};

const CURRENCY_TO_COUNTRY = {};
Object.values(COUNTRY_DATA).forEach((c) => {
  if (!CURRENCY_TO_COUNTRY[c.currency]) {
    CURRENCY_TO_COUNTRY[c.currency] = c.code;
  }
});

/**
 * Map location country labels / aliases (as stored on locations) to ISO codes.
 * Location forms store values like "USA", "India", "UK".
 */
const LOCATION_COUNTRY_ALIASES = {
  USA: "US",
  US: "US",
  "UNITED STATES": "US",
  "UNITED STATES OF AMERICA": "US",
  CANADA: "CA",
  CA: "CA",
  UK: "GB",
  GB: "GB",
  "UNITED KINGDOM": "GB",
  INDIA: "IN",
  IN: "IN",
  AUSTRALIA: "AU",
  AU: "AU",
  GERMANY: "DE",
  DE: "DE",
  FRANCE: "FR",
  FR: "FR",
  UAE: "AE",
  "UNITED ARAB EMIRATES": "AE",
  AE: "AE",
  SINGAPORE: "SG",
  SG: "SG",
  JAPAN: "JP",
  JP: "JP",
  CHINA: "CN",
  CN: "CN",
  BRAZIL: "BR",
  BR: "BR",
  "SOUTH AFRICA": "ZA",
  ZA: "ZA",
  "SAUDI ARABIA": "SA",
  SA: "SA",
  "NEW ZEALAND": "NZ",
  NZ: "NZ",
  MEXICO: "MX",
  MX: "MX",
};

/**
 * Resolve an ISO phone/country code from a location country string or ISO code.
 * Falls back to `fallback` (typically the company country) when unknown/empty/"Other".
 */
export function resolveCountryCodeFromLocation(locationCountry, fallback = "US") {
  if (!locationCountry || typeof locationCountry !== "string") {
    return COUNTRY_DATA[fallback] ? fallback : "US";
  }
  const normalized = locationCountry.trim().toUpperCase();
  if (!normalized || normalized === "OTHER") {
    return COUNTRY_DATA[fallback] ? fallback : "US";
  }
  if (COUNTRY_DATA[normalized]) return normalized;
  const mapped = LOCATION_COUNTRY_ALIASES[normalized];
  if (mapped && COUNTRY_DATA[mapped]) return mapped;
  // Match by country name / shortName
  const byName = Object.values(COUNTRY_DATA).find(
    (c) =>
      c.name.toUpperCase() === normalized ||
      c.shortName.toUpperCase() === normalized
  );
  if (byName) return byName.code;
  return COUNTRY_DATA[fallback] ? fallback : "US";
}

/**
 * Get country config by ISO country code (e.g. "IN", "US").
 * Falls back to "US" if not found.
 */
export function getCountryByCode(countryCode) {
  return COUNTRY_DATA[countryCode] || COUNTRY_DATA.US;
}

/**
 * Get country config by currency code (e.g. "INR", "USD").
 * Falls back to "US" if not found.
 */
export function getCountryByCurrency(currencyCode) {
  const cc = CURRENCY_TO_COUNTRY[currencyCode];
  return cc ? COUNTRY_DATA[cc] : COUNTRY_DATA.US;
}

/**
 * Format a number as currency using the country's locale and currency.
 * @param {number} amount
 * @param {string} currencyCode - e.g. "INR", "USD"
 * @param {object} [opts] - Extra Intl.NumberFormat options
 */
export function formatCurrency(amount, currencyCode = "INR", opts = {}) {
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

/**
 * Get just the currency symbol for display (e.g. in chart axis labels).
 */
export function getCurrencySymbol(currencyCode = "INR") {
  const country = getCountryByCurrency(currencyCode);
  return country.currencySymbol;
}

/**
 * Build a full phone number string: dialCode + localNumber
 */
export function buildFullPhone(countryCode, localNumber) {
  const country = getCountryByCode(countryCode);
  const digits = (localNumber || "").replace(/\D/g, "");
  return digits ? `${country.dialCode}${digits}` : "";
}

/**
 * Parse a full phone number into { countryCode, dialCode, localNumber }
 * by trying to match known dial codes.
 */
export function parsePhone(fullPhone) {
  if (!fullPhone) return { countryCode: "US", dialCode: "+1", localNumber: "" };
  const digits = fullPhone.replace(/\D/g, "");

  const sorted = Object.values(COUNTRY_DATA).sort(
    (a, b) => b.dialCode.length - a.dialCode.length
  );

  for (const c of sorted) {
    const dc = c.dialCode.replace("+", "");
    if (digits.startsWith(dc)) {
      return {
        countryCode: c.code,
        dialCode: c.dialCode,
        localNumber: digits.slice(dc.length),
      };
    }
  }

  return { countryCode: "US", dialCode: "+1", localNumber: digits };
}

/**
 * Get dial code map (for backwards compatibility with existing countryCodes objects)
 */
export function getDialCodeMap() {
  const map = {};
  Object.values(COUNTRY_DATA).forEach((c) => {
    map[c.code] = c.dialCode;
  });
  return map;
}

/**
 * Get country options array for dropdowns (sorted by name).
 */
export function getCountryOptions() {
  return Object.values(COUNTRY_DATA).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

/**
 * Get currency options array for dropdowns.
 * Returns unique currencies with their symbols.
 */
export function getCurrencyOptions() {
  const seen = new Set();
  return Object.values(COUNTRY_DATA)
    .filter((c) => {
      if (seen.has(c.currency)) return false;
      seen.add(c.currency);
      return true;
    })
    .map((c) => ({
      code: c.currency,
      symbol: c.currencySymbol,
      name: c.currencyName,
      flag: c.flag,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export { COUNTRY_DATA };
export default COUNTRY_DATA;
