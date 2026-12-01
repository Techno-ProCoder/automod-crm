import React, { useMemo, useState, useRef, useEffect } from "react";
import { FiChevronDown } from "react-icons/fi";

function staffLabel(s) {
  const name = `${s.first_name || ""} ${s.last_name || ""}`.trim() || "—";
  return `${name} – ${s.role || ""} (Tier ${s.tier_level ?? "?"})`;
}

export default function SearchableEmployeeSelect({ staff, value, onChange, inputStyle }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const blurTimer = useRef(null);

  const selected = useMemo(
    () => staff.find((s) => String(s.id) === String(value)),
    [staff, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((s) => staffLabel(s).toLowerCase().includes(q));
  }, [staff, query]);

  const baseInput = {
    width: "100%",
    padding: "6px 8px",
    border: "1px solid #E5E5E5",
    borderRadius: "4px",
    fontSize: "11px",
    background: "#FFFFFF",
    boxSizing: "border-box",
    ...inputStyle,
  };

  const closeDropdown = () => {
    setOpen(false);
    setQuery("");
  };

  const handleBlur = () => {
    blurTimer.current = setTimeout(closeDropdown, 200);
  };

  const handleSelect = (s) => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    onChange(String(s.id));
    closeDropdown();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div style={{ position: "relative", width: "100%" }}>
      {!open ? (
        <button
          type="button"
          aria-expanded={false}
          aria-haspopup="listbox"
          onClick={() => {
            if (blurTimer.current) clearTimeout(blurTimer.current);
            setQuery("");
            setOpen(true);
          }}
          style={{
            ...baseInput,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            cursor: "pointer",
            textAlign: "left",
            fontFamily: "inherit",
          }}
        >
          <span
            style={{
              color: selected ? "#1A1A1A" : "#999",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {selected ? staffLabel(selected) : "Select Employee"}
          </span>
          <FiChevronDown size={14} style={{ flexShrink: 0, color: "#4B4B4B" }} />
        </button>
      ) : (
        <>
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded
            aria-autocomplete="list"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onBlur={handleBlur}
            placeholder="Type to search by name or role..."
            style={{ ...baseInput, marginBottom: "4px" }}
          />
          <ul
            role="listbox"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: "100%",
              zIndex: 50,
              maxHeight: "220px",
              overflowY: "auto",
              margin: 0,
              padding: "4px 0",
              listStyle: "none",
              background: "#fff",
              border: "1px solid #E5E5E5",
              borderRadius: "4px",
              boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            {filtered.length === 0 ? (
              <li style={{ padding: "8px 12px", fontSize: "11px", color: "#666" }}>No matches</li>
            ) : (
              filtered.map((s) => (
                <li
                  key={s.id}
                  role="option"
                  aria-selected={String(s.id) === String(value)}
                  onMouseDown={() => handleSelect(s)}
                  style={{
                    padding: "8px 12px",
                    fontSize: "11px",
                    cursor: "pointer",
                    background: String(s.id) === String(value) ? "#FFF5EB" : "transparent",
                  }}
                >
                  {staffLabel(s)}
                </li>
              ))
            )}
          </ul>
        </>
      )}
    </div>
  );
}
