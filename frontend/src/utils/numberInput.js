/**
 * Display value for optional numeric inputs — empty when zero so typing does not prefix "0".
 */
export function numberInputDisplay(value) {
  if (value === null || value === undefined || value === "") return "";
  if (value === 0 || value === "0") return "";
  return value;
}

/** Whether a number input should accept decimal points (typing + paste). */
export function inputAllowsDecimal(target, options = {}) {
  if (options.allowDecimal === true) return true;
  if (target?.dataset?.numericInteger === "true") return false;
  if (target?.dataset?.numericDecimal === "true") return true;

  const step = target?.getAttribute?.("step");
  if (step != null && step !== "") {
    if (step === "any") return true;
    const stepNum = parseFloat(step);
    if (!Number.isNaN(stepNum) && stepNum > 0 && stepNum < 1) return true;
    if (!Number.isNaN(stepNum) && stepNum % 1 !== 0) return true;
  }

  for (const attr of ["min", "max"]) {
    const val = target?.getAttribute?.(attr);
    if (val != null && val !== "" && String(val).includes(".")) return true;
  }

  return false;
}

/**
 * Block letter keys and other non-numeric characters on number inputs.
 * Decimals allowed when data-numeric-decimal="true", fractional step, or decimal min/max.
 * Use data-numeric-integer="true" to force integers only.
 */
export function onNumericKeyDown(e, options = {}) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const allowDecimal = inputAllowsDecimal(e.target, options);
  const controlKeys = [
    "Backspace",
    "Delete",
    "Tab",
    "Escape",
    "Enter",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
  ];
  if (controlKeys.includes(e.key)) return;
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault();
    return;
  }
  if (allowDecimal && (e.key === "." || e.key === ",")) {
    if (e.key === ",") e.preventDefault();
    return;
  }
  if (/^\d$/.test(e.key)) return;
  e.preventDefault();
}

export function onNumericPaste(e, options = {}) {
  const allowDecimal = inputAllowsDecimal(e.target, options);
  const text = (e.clipboardData?.getData("text") || "").trim();
  if (!text) return;
  const ok = allowDecimal ? /^[\d.,]+$/.test(text) : /^\d+$/.test(text);
  if (!ok) e.preventDefault();
}

/** Strip non-digits (and optionally keep one decimal point). */
export function sanitizeNumericString(raw, { allowDecimal = false } = {}) {
  if (raw === null || raw === undefined) return "";
  let s = String(raw);
  if (!allowDecimal) return s.replace(/\D/g, "");
  s = s.replace(/[^\d.]/g, "");
  const dot = s.indexOf(".");
  if (dot !== -1) {
    s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "");
  }
  return s;
}

export function numericInputProps({ allowDecimal = false } = {}) {
  return {
    inputMode: allowDecimal ? "decimal" : "numeric",
    ...(allowDecimal ? { "data-numeric-decimal": "true" } : {}),
    onKeyDown: (e) => onNumericKeyDown(e, { allowDecimal }),
    onPaste: (e) => onNumericPaste(e, { allowDecimal }),
  };
}

/** Spread on cost / price / amount number inputs. */
export const moneyNumericProps = numericInputProps({ allowDecimal: true });

/**
 * Global behaviors for all number inputs: block arrow-key increment/decrement,
 * block alphabetic keys, and select "0" on focus so the next keystroke replaces it.
 */
export function setupNumberInputBehavior() {
  if (typeof document === "undefined") return () => {};

  const onKeyDown = (e) => {
    if (e.target?.tagName !== "INPUT" || e.target.type !== "number") return;
    onNumericKeyDown(e);
  };

  const onPaste = (e) => {
    if (e.target?.tagName !== "INPUT" || e.target.type !== "number") return;
    onNumericPaste(e);
  };

  const onFocusIn = (e) => {
    const el = e.target;
    if (el?.tagName !== "INPUT" || el.type !== "number") return;
    if (el.value === "0") {
      requestAnimationFrame(() => el.select());
    }
  };

  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("paste", onPaste, true);
  document.addEventListener("focusin", onFocusIn, true);

  return () => {
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("paste", onPaste, true);
    document.removeEventListener("focusin", onFocusIn, true);
  };
}
