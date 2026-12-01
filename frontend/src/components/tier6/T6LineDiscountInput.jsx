import React from "react";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { numberInputDisplay, sanitizeNumericString } from "../../utils/numberInput";
import { normalizeDiscountType } from "../../utils/lineDiscountPricing";

/**
 * % / Flat toggle + value input (same pattern as jobs PaymentBillingModal).
 */
export default function T6LineDiscountInput({
  discountType = "percent",
  discountValue = "",
  onTypeChange,
  onValueChange,
  disabled = false,
  ariaLabel = "Line discount",
  allowDecimal = true,
  className = "",
}) {
  const { getCurrSym } = useCompanyLocale();
  const type = normalizeDiscountType(discountType);
  const numericProps = allowDecimal
    ? { inputMode: "decimal", pattern: "[0-9]*[.,]?[0-9]*" }
    : { inputMode: "numeric", pattern: "[0-9]*" };

  return (
    <div className={`t6-line-discount-wrap ${className}`.trim()}>
      <button
        type="button"
        className={`t6-line-discount-toggle${type === "percent" ? " active" : ""}`}
        disabled={disabled}
        onClick={() => onTypeChange?.("percent")}
        aria-pressed={type === "percent"}
      >
        %
      </button>
      <button
        type="button"
        className={`t6-line-discount-toggle${type === "flat" ? " active" : ""}`}
        disabled={disabled}
        onClick={() => onTypeChange?.("flat")}
        aria-pressed={type === "flat"}
      >
        Flat
      </button>
      <input
        type="text"
        value={numberInputDisplay(discountValue)}
        onChange={(e) => onValueChange?.(sanitizeNumericString(e.target.value, { allowDecimal: true }))}
        placeholder="0"
        disabled={disabled}
        aria-label={ariaLabel}
        {...numericProps}
      />
      <span className="t6-line-discount-suffix">{type === "percent" ? "%" : getCurrSym()}</span>
    </div>
  );
}
