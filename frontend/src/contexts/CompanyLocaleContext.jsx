import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import { useAuthOptional } from "./AuthContext";
import {
  getCountryByCode,
  getCountryByCurrency,
  formatCurrency as _formatCurrency,
  getCurrencySymbol as _getCurrencySymbol,
  resolveCountryCodeFromLocation,
} from "../utils/countryConfig";

const CompanyLocaleContext = createContext(null);

function normalizeIsoCountry(code, fallback = "US") {
  if (!code || typeof code !== "string") {
    return resolveCountryCodeFromLocation("", fallback);
  }
  const trimmed = code.trim().toUpperCase();
  // Prefer resolving aliases ("USA", "Canada") and known ISO codes
  return resolveCountryCodeFromLocation(trimmed, fallback);
}

export function useCompanyLocale() {
  const ctx = useContext(CompanyLocaleContext);
  if (!ctx) {
    return {
      countryCode: "US",
      currency: "USD",
      currencySymbol: "$",
      defaultPhoneCountry: "US",
      formatMoney: (amount, opts) => _formatCurrency(amount, "USD", opts),
      getCurrSym: () => "$",
      loading: false,
    };
  }
  return ctx;
}

export function CompanyLocaleProvider({ children }) {
  const auth = useAuthOptional();
  const user = auth?.user ?? null;

  // Prefer company country already on the auth user (from profile / login)
  // so phone defaults are correct immediately — don't wait on a second fetch.
  const authCountry = normalizeIsoCountry(
    user?.companyCountryCode || user?.company_country_code,
    "US"
  );
  const authCurrency =
    user?.companyCurrency || user?.company_currency || null;

  const [companyLocale, setCompanyLocale] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchCompanyLocale = async () => {
      try {
        const token = localStorage.getItem("accessToken");
        const companyId = user?.companyId || user?.company_id;
        if (!token || !companyId) {
          setCompanyLocale(null);
          setLoading(false);
          return;
        }

        const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
        const res = await fetch(`${API_URL}/company-locale`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (data.success && data.locale) {
          setCompanyLocale(data.locale);
        }
      } catch (err) {
        console.error("Failed to fetch company locale:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchCompanyLocale();
  }, [user?.companyId, user?.company_id]);

  // Priority: API locale → auth user company fields → US
  const countryCode = normalizeIsoCountry(
    companyLocale?.country_code || user?.companyCountryCode || user?.company_country_code,
    authCountry || "US"
  );
  const currency =
    companyLocale?.currency ||
    authCurrency ||
    "USD";

  const countryInfo = useMemo(
    () => getCountryByCode(countryCode) || getCountryByCurrency(currency),
    [currency, countryCode]
  );

  const formatMoney = useCallback(
    (amount, opts = {}) => _formatCurrency(amount, currency, opts),
    [currency]
  );

  const getCurrSym = useCallback(
    () => _getCurrencySymbol(currency),
    [currency]
  );

  const value = useMemo(
    () => ({
      countryCode,
      currency,
      currencySymbol: countryInfo.currencySymbol,
      locale: countryInfo.locale,
      // Phone default must follow the company's country_code (e.g. CA for Tint Express)
      defaultPhoneCountry: countryCode,
      formatMoney,
      getCurrSym,
      loading,
      countryInfo,
    }),
    [countryCode, currency, countryInfo, formatMoney, getCurrSym, loading]
  );

  return (
    <CompanyLocaleContext.Provider value={value}>
      {children}
    </CompanyLocaleContext.Provider>
  );
}
