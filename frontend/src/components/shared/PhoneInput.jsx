import React, { useState, useEffect } from "react";
import {
  getCountryByCode,
  getCountryOptions,
  buildFullPhone,
} from "../../utils/countryConfig";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";

/**
 * Reusable phone number input with country code selector.
 * Renders a dropdown for country + flag + dial code, and an input for the local number.
 *
 * Props:
 *  - value: full phone string (e.g. "+919876543210") or just local digits
 *  - onChange(fullPhone, { countryCode, localNumber }): called on change
 *  - defaultCountry: ISO code override (defaults to company's country)
 *  - disabled: boolean
 *  - style: override wrapper style
 *  - inputStyle: override input style
 *  - placeholder: override placeholder
 *  - label: optional label text
 */
export default function PhoneInput({
  value = "",
  onChange,
  defaultCountry,
  disabled = false,
  style = {},
  inputStyle: customInputStyle = {},
  placeholder,
  label,
}) {
  const { defaultPhoneCountry } = useCompanyLocale();
  const resolvedDefault = defaultCountry || defaultPhoneCountry || "US";

  const [selectedCountry, setSelectedCountry] = useState(resolvedDefault);
  const [localNumber, setLocalNumber] = useState("");
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (initialized) return;
    const digits = String(value || "").replace(/\D/g, "");
    if (digits) {
      const countries = getCountryOptions();
      const sorted = countries.sort(
        (a, b) => b.dialCode.length - a.dialCode.length
      );
      let matched = false;
      for (const c of sorted) {
        const dc = c.dialCode.replace("+", "");
        // Only treat as a dial-code match when local digits remain —
        // bare "+91" / "+1" should not override the company/location default.
        if (digits.startsWith(dc) && digits.length > dc.length) {
          setSelectedCountry(c.code);
          setLocalNumber(digits.slice(dc.length));
          matched = true;
          break;
        }
      }
      if (!matched) {
        setSelectedCountry(resolvedDefault);
        setLocalNumber(digits);
      }
    } else {
      setSelectedCountry(resolvedDefault);
    }
    setInitialized(true);
  }, [value, initialized, resolvedDefault]);

  // Keep country selector in sync with location/company default while the
  // local number is still empty (user hasn't typed / overridden yet).
  useEffect(() => {
    if (!initialized) return;
    if (localNumber) return;
    if (!resolvedDefault) return;
    setSelectedCountry((prev) =>
      prev === resolvedDefault ? prev : resolvedDefault
    );
  }, [resolvedDefault, localNumber, initialized]);

  const country = getCountryByCode(selectedCountry);

  const handleCountryChange = (e) => {
    const cc = e.target.value;
    setSelectedCountry(cc);
    const full = buildFullPhone(cc, localNumber);
    onChange?.(full, { countryCode: cc, localNumber });
  };

  const handleNumberChange = (e) => {
    const raw = e.target.value.replace(/\D/g, "");
    const maxLen = country.phoneLength || 15;
    const trimmed = raw.slice(0, maxLen);
    setLocalNumber(trimmed);
    const full = buildFullPhone(selectedCountry, trimmed);
    onChange?.(full, { countryCode: selectedCountry, localNumber: trimmed });
  };

  const countryOptions = getCountryOptions();

  const wrapperStyle = {
    display: "flex",
    gap: 6,
    alignItems: "center",
    width: "100%",
    ...style,
  };

  const selectStyle = {
    flex: "0 0 auto",
    width: "auto",
    maxWidth: "52%",
    padding: "6px 8px",
    border: "1px solid #D1D5DB",
    borderRadius: 6,
    fontSize: 13,
    minWidth: 110,
    background: "#fff",
    cursor: disabled ? "not-allowed" : "pointer",
    boxSizing: "border-box",
    height: 34,
  };

  const inputBaseStyle = {
    flex: 1,
    width: "100%",
    minWidth: 0,
    padding: "8px 10px",
    border: "1px solid #D1D5DB",
    borderRadius: 6,
    fontSize: 13,
    outline: "none",
    boxSizing: "border-box",
    height: 34,
    ...customInputStyle,
  };

  return (
    <div>
      {label && (
        <div style={{ marginBottom: 4, fontWeight: 600, fontSize: 12 }}>
          {label}
        </div>
      )}
      <div style={wrapperStyle}>
        <select
          value={selectedCountry}
          onChange={handleCountryChange}
          disabled={disabled}
          style={selectStyle}
        >
          {countryOptions.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {c.shortName} ({c.dialCode})
            </option>
          ))}
        </select>
        <input
          type="tel"
          value={localNumber}
          onChange={handleNumberChange}
          disabled={disabled}
          placeholder={placeholder || country.phonePlaceholder}
          maxLength={country.phoneLength || 15}
          style={inputBaseStyle}
        />
      </div>
    </div>
  );
}
