import React, { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import {
  FiCalendar,
  FiDollarSign,
  FiChevronLeft,
  FiChevronRight,
  FiX,
  FiDownload,
  FiSearch,
  FiFilter,
  FiLock,
} from "react-icons/fi";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "./TablePagination";
import { staffTableScrollWrap, staffTableSurface, staffTableLayout, staffStickyTh, staffTdFixed } from "./staffTableUi";
import CrmSkeleton from "./CrmSkeleton";

const MONTH_NAMES = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

const STATUS_COLORS = {
  present: { bg: "#DCFCE7", text: "#15803D", label: "Present" },
  late:    { bg: "#FEF9C3", text: "#A16207", label: "Late" },
  absent:  { bg: "#FEE2E2", text: "#DC2626", label: "Absent" },
  on_leave:{ bg: "#F3E8FF", text: "#7C3AED", label: "On Leave" },
};

let _fmtCurrency = (n) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(n);
function fmtCurrency(n) {
  return _fmtCurrency(n);
}

function pad2(d) { return String(d).padStart(2, "0"); }

function firstOfMonth(y, m) { return `${y}-${pad2(m)}-01`; }
function lastOfMonth(y, m) { return `${y}-${pad2(m)}-${pad2(new Date(y, m, 0).getDate())}`; }

function generateStaffSalaryPdf(item, period) {
  const sal = item.salary;
  const isMonthly = sal.wage_type === "Monthly";
  const att = item.attendance_summary;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentW = pageW - margin * 2;

  const primary = [255, 122, 0];
  const dark = [26, 26, 26];
  const gray = [107, 114, 128];
  const white = [255, 255, 255];
  const lightGray = [249, 250, 251];

  doc.setFillColor(...primary);
  doc.rect(0, 0, pageW, 50, "F");
  doc.setFontSize(22);
  doc.setTextColor(...white);
  doc.setFont("helvetica", "bold");
  doc.text("SALARY SLIP", margin, 22);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`${MONTH_NAMES[(period?.month || 1) - 1]} ${period?.year || ""}`, margin, 34);
  doc.text(`Generated: ${new Date().toLocaleDateString("en-IN")}`, pageW - margin, 34, { align: "right" });

  let y = 62;

  doc.setFillColor(...lightGray);
  doc.roundedRect(margin, y, contentW, 42, 3, 3, "F");

  doc.setFontSize(9);
  doc.setTextColor(...gray);
  doc.setFont("helvetica", "normal");
  doc.text("Employee Name", margin + 6, y + 10);
  doc.text("Role", margin + 6, y + 24);
  doc.text("Employee ID", contentW / 2 + margin, y + 10);
  doc.text("Wage Type", contentW / 2 + margin, y + 24);

  doc.setFontSize(11);
  doc.setTextColor(...dark);
  doc.setFont("helvetica", "bold");
  doc.text(item.name || "—", margin + 6, y + 17);
  doc.setFont("helvetica", "normal");
  doc.text(item.role || "—", margin + 6, y + 31);
  doc.setFont("helvetica", "bold");
  doc.text(`#${item.staff_id}`, contentW / 2 + margin, y + 17);
  doc.setFont("helvetica", "normal");
  doc.text(sal.wage_type, contentW / 2 + margin, y + 31);

  y += 52;

  doc.setFontSize(11);
  doc.setTextColor(...primary);
  doc.setFont("helvetica", "bold");
  doc.text("SALARY BREAKDOWN", margin, y);
  y += 3;

  doc.setDrawColor(...primary);
  doc.setLineWidth(0.5);
  doc.line(margin, y, margin + contentW, y);
  y += 8;

  const rows = [];

  if (isMonthly) {
    rows.push(["Monthly Salary (Gross)", fmtCurrency(sal.gross_monthly_salary || item.wage_rate)]);
    rows.push(["Calendar Days in Month", String(sal.calendar_days_in_month || period?.calendar_days || "—")]);
    if (sal.monthly_uses_attendance === false) {
      rows.push(["Attendance adjustment", "Not applied — full monthly pay"]);
      rows.push(["Total Days Present (reference)", String(att.present)]);
      rows.push(["Total Days Absent (reference)", String(att.absent)]);
      rows.push(["Counted late check-ins (month)", String(att.late_checkins_counted ?? 0)]);
    } else {
      rows.push(["Allotted Days Off", String(sal.allotted_days_off ?? item.monthly_allotted_days_off ?? 0)]);
      rows.push(["Total Days Present", String(att.present)]);
      rows.push(["Total Days Absent", String(att.absent)]);
      rows.push(["Counted late check-ins (month)", String(att.late_checkins_counted ?? 0)]);
      const excessAbsent = sal.excess_absent_days ?? 0;
      rows.push(["Excess Absent Days (beyond allotted)", String(excessAbsent)]);
      rows.push(["Per Day Rate", fmtCurrency(sal.per_day_rate || 0)]);
      rows.push(["Salary Deduction", sal.salary_deduction > 0 ? `- ${fmtCurrency(sal.salary_deduction)}` : fmtCurrency(0)]);
    }
  } else {
    rows.push(["Per Day Wage Rate", fmtCurrency(sal.per_day_rate || item.wage_rate)]);
    rows.push(["Total Days Present (Worked)", String(sal.days_worked ?? att.present)]);
    rows.push(["Total Days Absent", String(att.absent)]);
    rows.push(["Counted late check-ins (month)", String(att.late_checkins_counted ?? 0)]);
  }

  autoTable(doc, {
    startY: y,
    head: [["Description", "Value"]],
    body: rows,
    theme: "striped",
    styles: { fontSize: 10, cellPadding: 5, textColor: dark },
    headStyles: { fillColor: primary, textColor: white, fontStyle: "bold", fontSize: 10 },
    alternateRowStyles: { fillColor: lightGray },
    columnStyles: {
      0: { cellWidth: contentW * 0.6, fontStyle: "normal" },
      1: { cellWidth: contentW * 0.4, halign: "right", fontStyle: "bold" },
    },
    margin: { left: margin, right: margin },
    tableWidth: contentW,
  });

  y = doc.lastAutoTable.finalY + 6;

  doc.setFillColor(...primary);
  doc.roundedRect(margin, y, contentW, 28, 3, 3, "F");
  doc.setFontSize(13);
  doc.setTextColor(...white);
  doc.setFont("helvetica", "bold");
  doc.text("NET SALARY", margin + 8, y + 12);
  doc.setFontSize(15);
  doc.text(fmtCurrency(sal.net_salary || 0), pageW - margin - 8, y + 12, { align: "right" });

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text("This is a system-generated salary slip.", margin + 8, y + 22);

  const footerY = doc.internal.pageSize.getHeight() - 20;
  doc.setFillColor(...primary);
  doc.rect(0, footerY, pageW, 20, "F");
  doc.setFontSize(8);
  doc.setTextColor(...white);
  doc.text(`Salary Slip — ${item.name} — ${MONTH_NAMES[(period?.month || 1) - 1]} ${period?.year || ""}`, pageW / 2, footerY + 12, { align: "center" });

  doc.save(`Salary_Slip_${(item.name || "staff").replace(/\s+/g, "_")}_${period?.year || ""}_${pad2(period?.month || 1)}.pdf`);
}

function CalendarModal({ isOpen, onClose, staffName, records, year, month }) {
  if (!isOpen) return null;

  const calendarDays = new Date(year, month, 0).getDate();
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay();

  const recordsByDate = {};
  for (const r of records) {
    if (!r.date) continue;
    const d = new Date(r.date + "T12:00:00Z");
    recordsByDate[d.getUTCDate()] = r;
  }

  const weeks = [];
  let week = new Array(firstDayOfWeek).fill(null);
  for (let day = 1; day <= calendarDays; day++) {
    week.push(day);
    if (week.length === 7) { weeks.push(week); week = []; }
  }
  if (week.length) { while (week.length < 7) week.push(null); weeks.push(week); }

  return (
    <div style={calS.overlay} onClick={onClose}>
      <div className="crm-modal-panel" style={{ width: "min(560px, 95vw)", maxHeight: "90vh" }} onClick={(e) => e.stopPropagation()}>
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <FiCalendar size={18} />
            <div>
              <h2 style={{ margin: 0 }}>{staffName} — Attendance</h2>
              <p className="crm-modal-header-subtitle">{MONTH_NAMES[month - 1]} {year}</p>
            </div>
          </div>
          <button type="button" className="crm-modal-close" onClick={onClose} aria-label="Close">
            <FiX size={18} />
          </button>
        </div>

        <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
        <div style={calS.legend}>
          {Object.entries(STATUS_COLORS).map(([k, v]) => (
            <span key={k} style={{ ...calS.legendItem, background: v.bg, color: v.text }}>{v.label}</span>
          ))}
          <span style={{ ...calS.legendItem, background: "#F3F4F6", color: "#6B7280" }}>No Record</span>
        </div>

        <table style={calS.table}>
          <thead>
            <tr>
              {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d => (
                <th key={d} style={calS.th}>{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, wi) => (
              <tr key={wi}>
                {w.map((day, di) => {
                  if (day === null) return <td key={di} style={calS.tdEmpty} />;
                  const rec = recordsByDate[day];
                  const sc = rec?.status ? STATUS_COLORS[rec.status] : null;
                  const today = new Date();
                  const isToday = today.getFullYear() === year && today.getMonth() + 1 === month && today.getDate() === day;
                  return (
                    <td key={di} style={{
                      ...calS.td,
                      background: sc ? sc.bg : "#F9FAFB",
                      color: sc ? sc.text : "#9CA3AF",
                      ...(isToday ? { boxShadow: "inset 0 0 0 2px #FF7A00", borderRadius: "6px" } : {}),
                    }} title={sc ? sc.label : "No record"}>
                      <div style={{ fontSize: "13px", fontWeight: 700 }}>{day}</div>
                      {sc && <div style={{ fontSize: "9px", fontWeight: 600, marginTop: "1px" }}>{sc.label}</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <div style={calS.summaryRow}>
          {Object.entries(STATUS_COLORS).map(([k, v]) => {
            const count = records.filter(r => r.status === k).length;
            return (
              <div key={k} style={calS.chip}>
                <span style={{ ...calS.dot, background: v.text }} />
                <span style={{ fontWeight: 600 }}>{count}</span>
                <span style={{ color: "#6B7280" }}>{v.label}</span>
              </div>
            );
          })}
        </div>
        </div>

        <div className="crm-modal-footer">
          <button type="button" className="crm-modal-btn crm-modal-btn-cancel" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function isTier1FamilyTier(tierLevel) {
  const n = Number(tierLevel);
  return n === 1 || n === 11;
}

function shouldHidePeerSalaryRow(item, { hidePeerCompensation, viewerUserId }) {
  if (!hidePeerCompensation) return false;
  if (item?.salary?._confidential) return true;
  if (!isTier1FamilyTier(item?.tier_level)) return false;
  if (
    viewerUserId != null &&
    item?.user_id != null &&
    String(viewerUserId) === String(item.user_id)
  ) {
    return false;
  }
  return true;
}

export default function SalaryTab({
  hidePeerCompensation = false,
  viewerUserId = null,
} = {}) {
  const { formatMoney } = useCompanyLocale();
  _fmtCurrency = (n) => formatMoney(n);
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [startDate, setStartDate] = useState(firstOfMonth(now.getFullYear(), now.getMonth() + 1));
  const [endDate, setEndDate] = useState(lastOfMonth(now.getFullYear(), now.getMonth() + 1));
  const [useCustomDates, setUseCustomDates] = useState(false);
  const [report, setReport] = useState([]);
  const [period, setPeriod] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [calendarModal, setCalendarModal] = useState({ open: false, staffName: "", records: [] });
  const [tablePage, setTablePage] = useState(1);

  useEffect(() => {
    if (!useCustomDates) {
      setStartDate(firstOfMonth(selectedYear, selectedMonth));
      setEndDate(lastOfMonth(selectedYear, selectedMonth));
    }
  }, [selectedYear, selectedMonth, useCustomDates]);

  const fetchSalaryReport = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const token = localStorage.getItem("accessToken");
      if (!token) { setError("No authentication token found."); return; }

      let url;
      if (useCustomDates && startDate && endDate) {
        url = getApiUrl(`attendance/salary-report?start_date=${startDate}&end_date=${endDate}`);
      } else {
        url = getApiUrl(`attendance/salary-report?year=${selectedYear}&month=${selectedMonth}`);
      }

      const res = await axios.get(url, { headers: { Authorization: `Bearer ${token}` } });
      if (res.data.success) {
        setReport(res.data.report || []);
        setPeriod(res.data.period || null);
      } else {
        setError(res.data.message || "Failed to fetch salary report");
      }
    } catch (err) {
      console.error("Salary report error:", err);
      const msg =
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message ||
        "Failed to fetch salary report";
      setError(typeof msg === "string" ? msg : "Failed to fetch salary report");
    } finally {
      setLoading(false);
    }
  }, [selectedYear, selectedMonth, startDate, endDate, useCustomDates]);

  useEffect(() => { fetchSalaryReport(); }, [fetchSalaryReport]);

  const goPrevMonth = () => {
    setUseCustomDates(false);
    if (selectedMonth === 1) { setSelectedMonth(12); setSelectedYear(y => y - 1); }
    else setSelectedMonth(m => m - 1);
  };
  const goNextMonth = () => {
    setUseCustomDates(false);
    if (selectedMonth === 12) { setSelectedMonth(1); setSelectedYear(y => y + 1); }
    else setSelectedMonth(m => m + 1);
  };

  const filtered = useMemo(
    () =>
      report.filter(
        (r) =>
          r.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (r.role || "").toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [report, searchTerm]
  );
  const totalNet = filtered.reduce((sum, r) => {
    if (shouldHidePeerSalaryRow(r, { hidePeerCompensation, viewerUserId })) return sum;
    return sum + (r.salary?.net_salary || 0);
  }, 0);

  const { slice: pagedRows, total: filteredTotal, safePage, startIndex } = usePagedSlice(
    filtered,
    tablePage,
    STAFF_TABLE_PAGE_SIZE
  );

  useEffect(() => {
    setTablePage(1);
  }, [searchTerm, selectedYear, selectedMonth, useCustomDates, startDate, endDate, report.length]);

  useEffect(() => {
    if (tablePage !== safePage) setTablePage(safePage);
  }, [tablePage, safePage]);

  const exportAllPdf = () => {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14);
    doc.text(`Salary Report — ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`, 14, 18);

    const rows = filtered.map(r => {
      const s = r.salary;
      const isM = s.wage_type === "Monthly";
      const confidential = shouldHidePeerSalaryRow(r, { hidePeerCompensation, viewerUserId });
      return [
        r.name, r.role || "—",
        confidential ? "Confidential" : s.wage_type,
        confidential ? "Confidential" : fmtCurrency(r.wage_rate),
        String(r.attendance_summary.present),
        String(r.attendance_summary.absent),
        String(r.attendance_summary.late_checkins_counted ?? 0),
        confidential ? "—" : (isM ? String(s.excess_absent_days ?? 0) : "—"),
        confidential ? "—" : (isM ? fmtCurrency(s.salary_deduction || 0) : "—"),
        confidential ? "Confidential" : fmtCurrency(s.net_salary || 0),
      ];
    });

    autoTable(doc, {
      startY: 24,
      head: [["Name","Role","Type","Wage Rate","Present","Absent","Late (ct)","Excess Absent","Deduction","Net Salary"]],
      body: rows,
      styles: { fontSize: 9 },
      headStyles: { fillColor: [255, 122, 0] },
    });
    doc.save(`salary_report_${selectedYear}_${selectedMonth}.pdf`);
  };

  return (
    <div style={st.container}>
      {/* Controls */}
      <div style={st.controlsBar}>
        <div style={st.monthNav}>
          <button style={st.navBtn} onClick={goPrevMonth}><FiChevronLeft size={16} /></button>
          <div style={st.monthDisplay}>
            <FiCalendar size={14} style={{ color: "#FF7A00" }} />
            <span style={st.monthText}>{MONTH_NAMES[selectedMonth - 1]} {selectedYear}</span>
          </div>
          <button style={st.navBtn} onClick={goNextMonth}><FiChevronRight size={16} /></button>
        </div>

        <div style={st.dateFilterSection}>
          <button
            style={{ ...st.filterToggle, ...(useCustomDates ? { background: "#FFF7ED", borderColor: "#FF7A00", color: "#FF7A00" } : {}) }}
            onClick={() => setUseCustomDates(v => !v)}
            title="Toggle custom date range"
          >
            <FiFilter size={12} />
            {useCustomDates ? "Custom Dates" : "Full Month"}
          </button>
          {useCustomDates && (
            <>
              <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} style={st.dateInput} />
              <span style={{ color: "#6B7280", fontSize: "12px" }}>to</span>
              <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} style={st.dateInput} />
            </>
          )}
        </div>

        <div style={st.controlsRight}>
          <div style={st.searchWrap}>
            <FiSearch size={13} style={{ color: "#9CA3AF", position: "absolute", left: "8px", top: "8px" }} />
            <input type="text" placeholder="Search staff..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} style={st.searchInput} />
          </div>
          <button style={st.exportBtn} onClick={exportAllPdf} title="Export All PDF"><FiDownload size={14} /> Export All</button>
        </div>
      </div>

      {/* Summary */}
      {period && !loading && (
        <div style={st.summaryStrip}>
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>Calendar Days</span>
            <span style={st.summaryValue}>{period.calendar_days}</span>
          </div>
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>Staff Count</span>
            <span style={st.summaryValue}>{filtered.length}</span>
          </div>
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>Total Payout</span>
            <span style={{ ...st.summaryValue, color: "#15803D" }}>{fmtCurrency(totalNet)}</span>
          </div>
        </div>
      )}

      {loading && (
        <CrmSkeleton name="salary-tab-report" loading layout="salary-tab-report">
          <div style={{ minHeight: 200, width: "100%" }} />
        </CrmSkeleton>
      )}
      {error && !loading && <div style={st.errorState}>{error}</div>}
      {!loading && !error && filtered.length === 0 && (
        <div style={st.emptyState}>
          <FiDollarSign size={40} style={{ color: "#D1D5DB", marginBottom: "12px" }} />
          <p style={{ fontWeight: 600, color: "#1A1A1A" }}>No salary data found</p>
          <p style={{ fontSize: "12px", color: "#6B7280" }}>No staff records for the selected period</p>
        </div>
      )}

      {/* Table */}
      {!loading && !error && filtered.length > 0 && (
        <div style={{ ...st.tableWrapper, ...staffTableSurface, padding: 0, overflow: "hidden" }}>
          <div style={staffTableScrollWrap}>
            <table style={{ ...st.table, ...staffTableLayout }}>
              <thead>
                <tr>
                  <th style={staffStickyTh({ width: "3%", textAlign: "center" })}>#</th>
                  <th style={staffStickyTh({ width: "28%" })}>Employee</th>
                  <th style={staffStickyTh({ width: "6%" })}>Type</th>
                  <th style={staffStickyTh({ width: "7%" })}>Rate</th>
                  <th style={staffStickyTh({ width: "6%" })}>Days off</th>
                  <th style={staffStickyTh({ width: "4%" })}>Pres.</th>
                  <th style={staffStickyTh({ width: "4%" })}>Abs.</th>
                  <th style={staffStickyTh({ width: "4%" })}>Late</th>
                  <th style={staffStickyTh({ width: "5%" })}>Excess</th>
                  <th style={staffStickyTh({ width: "6%" })}>Per day</th>
                  <th style={staffStickyTh({ width: "6%" })}>Deduct.</th>
                  <th style={staffStickyTh({ width: "12%" })}>Net</th>
                  <th style={staffStickyTh({ width: "9%" })}>Actions</th>
                </tr>
              </thead>
              <tbody>
              {pagedRows.map((item, rowIdx) => {
                const sal = item.salary;
                const isM = sal.wage_type === "Monthly";
                const att = item.attendance_summary;
                const monthlyUsesAtt = sal.monthly_uses_attendance !== false;
                const rowNum = startIndex + rowIdx + 1;
                const confidential = shouldHidePeerSalaryRow(item, {
                  hidePeerCompensation,
                  viewerUserId,
                });
                return (
                  <tr key={item.staff_id} style={st.tr}>
                    <td style={{ ...st.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>{rowNum}</td>
                    <td style={{ ...st.td, ...staffTdFixed() }} title={`${item.name} · ${item.role || "—"}`}>
                      <span style={{ fontWeight: 600, color: "#1A1A1A" }}>{item.name}</span>
                      <span style={{ color: "#6B7280", fontWeight: 500 }}> · {item.role || "—"}</span>
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed() }}>
                      {confidential ? (
                        <span style={{ color: "#9CA3AF", fontSize: 11, fontWeight: 600, filter: "blur(2px)", userSelect: "none" }}>Confidential</span>
                      ) : (
                        <span style={{
                          ...st.badge,
                          background: isM ? "#EFF6FF" : "#FFF7ED",
                          color: isM ? "#2563EB" : "#C2410C",
                          border: isM ? "1px solid #BFDBFE" : "1px solid #FED7AA",
                        }}>{sal.wage_type}</span>
                      )}
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed(), fontWeight: 600 }}>
                      {confidential
                        ? <span style={{ color: "#9CA3AF", letterSpacing: "0.12em", filter: "blur(3px)", userSelect: "none" }}>••••••</span>
                        : fmtCurrency(item.wage_rate)}
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed() }}>
                      {confidential
                        ? <span style={{ color: "#9CA3AF", letterSpacing: "0.12em", filter: "blur(3px)", userSelect: "none" }}>••</span>
                        : isM
                          ? monthlyUsesAtt
                            ? <span style={{ ...st.badge, background: "#F3E8FF", color: "#7C3AED", border: "1px solid #DDD6FE" }}>{item.monthly_allotted_days_off} days</span>
                            : <span style={{ color: "#9CA3AF" }}>—</span>
                          : <span style={{ color: "#9CA3AF" }}>—</span>}
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed() }}><span style={{ color: "#15803D", fontWeight: 600 }}>{att.present}</span></td>
                    <td style={{ ...st.td, ...staffTdFixed() }}><span style={{ color: att.absent > 0 ? "#DC2626" : "#6B7280", fontWeight: 600 }}>{att.absent}</span></td>
                    <td style={{ ...st.td, ...staffTdFixed() }}>
                      <span style={{ fontWeight: 600, color: (att.late_checkins_counted || 0) > 0 ? "#C2410C" : "#6B7280" }}>
                        {att.late_checkins_counted ?? 0}
                      </span>
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed() }}>
                      {confidential
                        ? <span style={{ color: "#9CA3AF" }}>—</span>
                        : isM
                          ? monthlyUsesAtt
                            ? <span style={{ fontWeight: 600, color: (sal.excess_absent_days || 0) > 0 ? "#DC2626" : "#15803D" }}>{sal.excess_absent_days ?? 0}</span>
                            : <span style={{ color: "#9CA3AF" }}>—</span>
                          : <span style={{ color: "#9CA3AF" }}>—</span>}
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed() }}>
                      {confidential
                        ? <span style={{ color: "#9CA3AF", letterSpacing: "0.12em", filter: "blur(3px)", userSelect: "none" }}>••••</span>
                        : isM && !monthlyUsesAtt
                          ? <span style={{ color: "#9CA3AF" }}>—</span>
                          : <span style={{ fontWeight: 500 }}>{fmtCurrency(sal.per_day_rate || 0)}</span>}
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed() }}>
                      {confidential
                        ? <span style={{ color: "#9CA3AF", letterSpacing: "0.12em", filter: "blur(3px)", userSelect: "none" }}>••••</span>
                        : isM
                          ? monthlyUsesAtt
                            ? <span style={{ fontWeight: 600, color: (sal.salary_deduction || 0) > 0 ? "#DC2626" : "#15803D" }}>
                                {(sal.salary_deduction || 0) > 0 ? `−${fmtCurrency(sal.salary_deduction)}` : fmtCurrency(0)}
                              </span>
                            : <span style={{ color: "#9CA3AF" }}>—</span>
                          : <span style={{ color: "#9CA3AF" }}>—</span>}
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed() }}>
                      {confidential ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#64748b", fontSize: 11, fontWeight: 600 }}>
                          <FiLock size={12} /> Confidential
                        </span>
                      ) : (
                        <span style={{ fontWeight: 700, color: "#1A1A1A", fontSize: "12px" }}>{fmtCurrency(sal.net_salary || 0)}</span>
                      )}
                    </td>
                    <td style={{ ...st.td, ...staffTdFixed(), overflow: "visible" }}>
                      <div style={{ display: "flex", gap: "4px" }}>
                        <button style={st.actionBtn} onClick={() => setCalendarModal({ open: true, staffName: item.name, records: item.attendance_records || [] })} title="View attendance">
                          <FiCalendar size={13} />
                        </button>
                        <button
                          style={{
                            ...st.actionBtn,
                            color: confidential ? "#9CA3AF" : "#15803D",
                            cursor: confidential ? "not-allowed" : "pointer",
                            opacity: confidential ? 0.55 : 1,
                          }}
                          onClick={() => {
                            if (confidential) return;
                            generateStaffSalaryPdf(item, period);
                          }}
                          disabled={confidential}
                          title={confidential ? "Salary slip confidential for this staff" : "Download salary slip"}
                        >
                          <FiDownload size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              </tbody>
              <tfoot>
                <tr style={st.footerRow}>
                  <td style={st.footerTd} colSpan={11}>
                    <span style={{ fontWeight: 700 }}>Total Payout</span>
                  </td>
                  <td style={st.footerTd}>
                    <span style={{ fontWeight: 700, color: "#15803D", fontSize: "14px" }}>{fmtCurrency(totalNet)}</span>
                  </td>
                  <td style={st.footerTd} />
                </tr>
              </tfoot>
            </table>
          </div>
          <TablePagination
            page={tablePage}
            pageSize={STAFF_TABLE_PAGE_SIZE}
            total={filteredTotal}
            onPageChange={setTablePage}
            itemLabel="staff"
          />
        </div>
      )}

      <CalendarModal
        isOpen={calendarModal.open}
        onClose={() => setCalendarModal({ open: false, staffName: "", records: [] })}
        staffName={calendarModal.staffName}
        records={calendarModal.records}
        year={selectedYear}
        month={selectedMonth}
      />
    </div>
  );
}

/* ── Styles ── */
const st = {
  container: { marginTop: "8px" },
  controlsBar: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    background: "#FFF", border: "1px solid #E5E5E5", borderRadius: "8px",
    padding: "10px 14px", marginBottom: "12px", flexWrap: "wrap", gap: "10px",
  },
  monthNav: { display: "flex", alignItems: "center", gap: "6px" },
  navBtn: {
    background: "#F9F9F9", border: "1px solid #E5E5E5", borderRadius: "6px",
    padding: "6px 8px", cursor: "pointer", display: "flex", alignItems: "center",
    justifyContent: "center", color: "#4B4B4B",
  },
  monthDisplay: { display: "flex", alignItems: "center", gap: "6px", minWidth: "150px", justifyContent: "center" },
  monthText: { fontSize: "14px", fontWeight: 700, color: "#1A1A1A" },
  dateFilterSection: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" },
  filterToggle: {
    display: "flex", alignItems: "center", gap: "4px", padding: "6px 10px",
    border: "1px solid #E5E5E5", borderRadius: "6px", background: "#F9F9F9",
    cursor: "pointer", fontSize: "11px", fontWeight: 600, color: "#4B4B4B",
  },
  dateInput: {
    padding: "6px 8px", border: "1px solid #E5E5E5", borderRadius: "6px",
    fontSize: "11px", outline: "none", background: "#F9F9F9", color: "#1A1A1A", width: "125px",
  },
  controlsRight: { display: "flex", alignItems: "center", gap: "8px" },
  searchWrap: { position: "relative" },
  searchInput: {
    padding: "7px 10px 7px 28px", border: "1px solid #E5E5E5", borderRadius: "6px",
    fontSize: "12px", outline: "none", width: "160px", background: "#F9F9F9",
  },
  exportBtn: {
    display: "flex", alignItems: "center", gap: "4px", background: "#FF7A00",
    color: "#FFF", border: "none", borderRadius: "6px", padding: "7px 14px",
    fontSize: "12px", fontWeight: 600, cursor: "pointer",
  },
  summaryStrip: { display: "flex", gap: "12px", marginBottom: "12px", flexWrap: "wrap" },
  summaryItem: {
    flex: 1, minWidth: "140px", background: "#FFF", border: "1px solid #E5E5E5",
    borderRadius: "8px", padding: "12px 16px", display: "flex", flexDirection: "column", gap: "4px",
  },
  summaryLabel: { fontSize: "11px", fontWeight: 600, color: "#6B7280", textTransform: "uppercase", letterSpacing: "0.5px" },
  summaryValue: { fontSize: "20px", fontWeight: 700, color: "#1A1A1A" },
  loadingState: { display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", padding: "60px 20px", color: "#6B7280", fontSize: "14px" },
  spinner: { width: "20px", height: "20px", border: "2px solid #E5E5E5", borderTopColor: "#FF7A00", borderRadius: "50%", animation: "salTabSpin 0.6s linear infinite" },
  errorState: { padding: "20px", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: "8px", color: "#DC2626", fontSize: "13px", fontWeight: 500, textAlign: "center" },
  emptyState: { padding: "60px 20px", textAlign: "center", background: "#FFF", border: "1px solid #E5E5E5", borderRadius: "8px" },
  tableWrapper: { background: "#FFF", border: "1px solid #E5E5E5", borderRadius: "8px", overflow: "auto" },
  table: { width: "100%", maxWidth: "100%", minWidth: 0, borderCollapse: "collapse", fontSize: "11px" },
  tableHeader: { background: "#F9FAFB", borderBottom: "2px solid #E5E5E5" },
  th: { padding: "10px 12px", textAlign: "left", fontWeight: 700, fontSize: "11px", color: "#4B4B4B", textTransform: "uppercase", letterSpacing: "0.3px", whiteSpace: "nowrap" },
  tr: { borderBottom: "1px solid #F3F4F6" },
  td: { padding: "8px 6px", verticalAlign: "middle", whiteSpace: "nowrap" },
  empCell: { display: "flex", alignItems: "center", gap: "10px" },
  avatar: {
    width: "32px", height: "32px", borderRadius: "6px", background: "#FFF7ED",
    color: "#FF7A00", display: "flex", alignItems: "center", justifyContent: "center",
    fontWeight: 700, fontSize: "13px", border: "1px solid #FED7AA", flexShrink: 0,
  },
  empName: { fontWeight: 600, color: "#1A1A1A", fontSize: "13px" },
  empRole: { fontSize: "11px", color: "#6B7280" },
  badge: { display: "inline-block", padding: "3px 8px", borderRadius: "4px", fontSize: "11px", fontWeight: 600 },
  actionBtn: {
    background: "#F9F9F9", border: "1px solid #E5E5E5", borderRadius: "5px",
    padding: "5px 7px", cursor: "pointer", display: "flex", alignItems: "center",
    justifyContent: "center", color: "#FF7A00",
  },
  footerRow: { background: "#F9FAFB", borderTop: "2px solid #E5E5E5" },
  footerTd: { padding: "12px", textAlign: "left" },
};

const calS = {
  overlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999 },
  modal: { background: "#FFF", borderRadius: "12px", width: "min(560px, 95vw)", maxHeight: "90vh", overflow: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.15)", padding: "24px" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" },
  title: { fontSize: "16px", fontWeight: 700, color: "#1A1A1A", margin: 0, display: "flex", alignItems: "center", gap: "8px" },
  subtitle: { fontSize: "13px", color: "#6B7280", margin: "4px 0 0 0" },
  closeBtn: { background: "#F3F4F6", border: "none", borderRadius: "6px", padding: "6px", cursor: "pointer", color: "#4B4B4B", display: "flex", alignItems: "center", justifyContent: "center" },
  legend: { display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "16px" },
  legendItem: { padding: "3px 8px", borderRadius: "4px", fontSize: "10px", fontWeight: 600 },
  table: { width: "100%", borderCollapse: "collapse", tableLayout: "fixed" },
  th: { padding: "8px 4px", textAlign: "center", fontSize: "11px", fontWeight: 700, color: "#6B7280", textTransform: "uppercase" },
  td: { padding: "8px 4px", textAlign: "center", verticalAlign: "top", height: "52px", border: "1px solid #F3F4F6", borderRadius: "4px" },
  tdEmpty: { padding: "8px 4px", height: "52px", border: "1px solid transparent" },
  summaryRow: { display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "16px", paddingTop: "16px", borderTop: "1px solid #E5E5E5" },
  chip: { display: "flex", alignItems: "center", gap: "6px", padding: "6px 10px", background: "#F9FAFB", borderRadius: "6px", fontSize: "12px", border: "1px solid #E5E5E5" },
  dot: { width: "8px", height: "8px", borderRadius: "50%", flexShrink: 0 },
};

if (typeof document !== "undefined" && !document.getElementById("sal-tab-spin")) {
  const tag = document.createElement("style");
  tag.id = "sal-tab-spin";
  tag.textContent = "@keyframes salTabSpin { to { transform: rotate(360deg); } }";
  document.head.appendChild(tag);
}
