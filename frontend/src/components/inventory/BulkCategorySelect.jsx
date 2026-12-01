import React from "react";
import ReactDOM from "react-dom";
import { FiChevronDown } from "react-icons/fi";

export default function BulkCategorySelect({
  index,
  value,
  onChange,
  validCategories,
  dropdownRow,
  setDropdownRow,
  searchTerm,
  setSearchTerm,
  triggerRef,
  dropdownRect
}) {
  const isOpen = dropdownRow === index;
  const displayTerm = isOpen ? searchTerm : (value || "");

  const filtered = validCategories.filter(
    (cat) => !searchTerm || cat.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const canCreate =
    searchTerm &&
    !validCategories.some((cat) => cat.toLowerCase() === searchTerm.toLowerCase());

  return (
    <div
      ref={(el) => { triggerRef.current[index] = el; }}
      style={{ position: "relative", width: "100%", maxWidth: "100%", boxSizing: "border-box" }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "2px",
          height: "32px",
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
          padding: "0 6px 0 8px",
          border: "1px solid #E5E5E5",
          borderRadius: "6px",
          background: "#f9f9f9",
          overflow: "hidden"
        }}
      >
        <input
          type="text"
          required
          value={displayTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setDropdownRow(index);
            onChange(e.target.value);
          }}
          onFocus={() => {
            setDropdownRow(index);
            setSearchTerm(value || "");
          }}
          onBlur={() => setTimeout(() => setDropdownRow(null), 220)}
          placeholder="Category..."
          style={{
            border: "none",
            outline: "none",
            flex: 1,
            minWidth: 0,
            fontSize: "12px",
            textTransform: "capitalize",
            background: "transparent",
            padding: 0
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            setDropdownRow(isOpen ? null : index);
            if (!isOpen) setSearchTerm(value || "");
          }}
          style={{
            border: "none",
            background: "transparent",
            cursor: "pointer",
            padding: "2px",
            display: "flex",
            alignItems: "center",
            color: "#4B4B4B",
            flexShrink: 0
          }}
          aria-label="Open category list"
        >
          <FiChevronDown
            size={14}
            style={{
              transform: isOpen ? "rotate(180deg)" : "none",
              transition: "transform 0.2s"
            }}
          />
        </button>
      </div>
      {isOpen && dropdownRect && ReactDOM.createPortal(
        <div
          role="listbox"
          style={{
            position: "fixed",
            top: dropdownRect.top,
            left: dropdownRect.left,
            width: dropdownRect.width,
            minWidth: dropdownRect.width,
            maxWidth: dropdownRect.width,
            maxHeight: "180px",
            overflowY: "auto",
            background: "#fff",
            border: "1px solid #E5E5E5",
            borderRadius: "6px",
            boxShadow: "0 6px 16px rgba(0,0,0,0.12)",
            zIndex: 100000
          }}
        >
          {filtered.map((cat, idx) => (
            <div
              key={idx}
              role="option"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(cat);
                setSearchTerm("");
                setDropdownRow(null);
              }}
              style={{
                padding: "6px 10px",
                cursor: "pointer",
                fontSize: "12px",
                borderBottom: "1px solid #f3f4f6",
                textTransform: "capitalize",
                color: "#1A1A1A"
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#f9f9f9"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
            >
              {cat}
            </div>
          ))}
          {canCreate && (
            <div
              role="option"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(searchTerm);
                setDropdownRow(null);
              }}
              style={{
                padding: "6px 10px",
                cursor: "pointer",
                fontSize: "12px",
                color: "#FF7A00",
                fontWeight: 600,
                background: "#FFF5EB",
                borderTop: "1px solid #E5E5E5"
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#FFE5CC"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#FFF5EB"; }}
            >
              + Create &quot;{searchTerm}&quot;
            </div>
          )}
          {!searchTerm && validCategories.length === 0 && (
            <div style={{ padding: "8px 10px", fontSize: "12px", color: "#999" }}>
              Type to create a new category
            </div>
          )}
          {searchTerm && filtered.length === 0 && !canCreate && (
            <div style={{ padding: "8px 10px", fontSize: "12px", color: "#999" }}>
              No matching categories
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
