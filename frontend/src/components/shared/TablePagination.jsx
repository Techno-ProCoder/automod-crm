import React, { useMemo } from "react";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";

export const STAFF_TABLE_PAGE_SIZE = 10;

export function usePagedSlice(items, page, pageSize) {
  return useMemo(() => {
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(Math.max(total, 1) / pageSize));
    const safePage = total === 0 ? 1 : Math.min(Math.max(1, page), totalPages);
    const start = total === 0 ? 0 : (safePage - 1) * pageSize;
    const slice = total === 0 ? [] : items.slice(start, start + pageSize);
    return { slice, total, totalPages, safePage, startIndex: start };
  }, [items, page, pageSize]);
}

const bar = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  flexWrap: "wrap",
  gap: "8px",
  padding: "10px 14px",
  borderTop: "1px solid #E5E5E5",
  background: "#FAFAFA",
  fontSize: "12px",
  color: "#4B4B4B",
};

const btn = {
  display: "inline-flex",
  alignItems: "center",
  gap: "4px",
  background: "#FFF",
  border: "1px solid #E5E5E5",
  borderRadius: "6px",
  padding: "6px 12px",
  cursor: "pointer",
  fontSize: "12px",
  fontWeight: 600,
  color: "#1A1A1A",
};

export default function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  itemLabel = "rows",
}) {
  const totalPages = Math.max(1, Math.ceil((total || 0) / pageSize));
  const safePage = total === 0 ? 1 : Math.min(Math.max(1, page), totalPages);
  const from = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, total);

  return (
    <div style={bar}>
      <span style={{ fontWeight: 500 }}>
        {total === 0
          ? `0 ${itemLabel}`
          : `${from}–${to} of ${total} ${itemLabel}`}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <button
          type="button"
          style={{
            ...btn,
            opacity: safePage <= 1 || total === 0 ? 0.45 : 1,
            cursor: safePage <= 1 || total === 0 ? "not-allowed" : "pointer",
          }}
          disabled={safePage <= 1 || total === 0}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Previous page"
        >
          <FiChevronLeft size={16} />
          Prev
        </button>
        <span style={{ fontWeight: 600, minWidth: "72px", textAlign: "center" }}>
          {total === 0 ? "—" : `Page ${safePage} / ${totalPages}`}
        </span>
        <button
          type="button"
          style={{
            ...btn,
            opacity: safePage >= totalPages || total === 0 ? 0.45 : 1,
            cursor: safePage >= totalPages || total === 0 ? "not-allowed" : "pointer",
          }}
          disabled={safePage >= totalPages || total === 0}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Next page"
        >
          Next
          <FiChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
