import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { FiChevronDown } from "react-icons/fi";
import {
  numericInputProps,
  sanitizeNumericString,
} from "../../utils/numberInput";

const ioNumericDecimal = numericInputProps({ allowDecimal: true });

/** Editable tax % with company preset dropdown (type or pick). Uses portal so lists are not clipped in tables. */
export default function IoLineTaxCombobox({ taxRates, taxRate, onChange, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [menuRect, setMenuRect] = useState(null);
  const wrapRef = useRef(null);
  const inputWrapRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (taxRate === "" || taxRate == null) setText("");
    else setText(String(taxRate));
  }, [taxRate]);

  const updateMenuRect = useCallback(() => {
    const el = inputWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setMenuRect({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 120),
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setMenuRect(null);
      return;
    }
    updateMenuRect();
  }, [open, text, updateMenuRect]);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updateMenuRect();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, updateMenuRect]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      const inInput = wrapRef.current?.contains(e.target);
      const inMenu = menuRef.current?.contains(e.target);
      if (!inInput && !inMenu) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const options = useMemo(() => {
    const presets = [
      { id: "", label: "— No Tax —", rate: "" },
      ...taxRates.map((t) => ({
        id: t.id,
        label: t.name ? `${t.name} (${t.rate}%)` : `${t.rate}%`,
        rate: String(t.rate),
      })),
    ];
    const q = text.trim().toLowerCase();
    if (!q) return presets;
    return presets.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.rate && o.rate.includes(q))
    );
  }, [taxRates, text]);

  const applySelection = (opt) => {
    if (!opt.id) {
      onChange({ tax_type_id: "", tax_rate: "" });
      setText("");
    } else {
      onChange({ tax_type_id: opt.id, tax_rate: opt.rate });
      setText(opt.rate);
    }
    setOpen(false);
  };

  const menuContent =
    options.length === 0 ? (
      <li className="t6-po-sku-combobox-empty">No matching tax rates</li>
    ) : (
      options.map((opt) => (
        <li key={opt.id || "no-tax"}>
          <button
            type="button"
            role="option"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applySelection(opt)}
          >
            {opt.label}
          </button>
        </li>
      ))
    );

  return (
    <div ref={wrapRef} className="t6-po-sku-combobox t6-po-tax-combobox">
      <div ref={inputWrapRef} className="t6-po-sku-combobox-input-wrap">
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder="0"
          value={text}
          disabled={disabled}
          onChange={(e) => {
            const raw = sanitizeNumericString(e.target.value, { allowDecimal: true });
            setText(raw);
            setOpen(true);
            const matched =
              raw !== ""
                ? taxRates.find((t) => Math.abs(parseFloat(t.rate) - parseFloat(raw)) < 0.001)
                : null;
            onChange({
              tax_rate: raw,
              tax_type_id: matched ? matched.id : "",
            });
          }}
          onFocus={() => !disabled && setOpen(true)}
          {...ioNumericDecimal}
          aria-label="Tax rate percent"
        />
        <button
          type="button"
          className="t6-po-tax-chevron-btn"
          tabIndex={-1}
          aria-label="Show tax presets"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => !disabled && setOpen((prev) => !prev)}
        >
          <FiChevronDown size={14} aria-hidden />
        </button>
      </div>
      {open && menuRect && typeof document !== "undefined"
        ? createPortal(
            <ul
              ref={menuRef}
              className="t6-po-sku-combobox-list t6-po-sku-combobox-list--portal"
              role="listbox"
              style={{
                position: "fixed",
                top: menuRect.top,
                left: menuRect.left,
                width: menuRect.width,
              }}
            >
              {menuContent}
            </ul>,
            document.body
          )
        : null}
    </div>
  );
}
