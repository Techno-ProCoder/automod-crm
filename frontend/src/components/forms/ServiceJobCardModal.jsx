import React, { useEffect, useRef, useState, useCallback } from "react";
import { jsPDF } from "jspdf";
import {
  FiX,
  FiDownload,
  FiRotateCcw,
  FiMapPin,
  FiPhone,
  FiGlobe,
  FiUser,
  FiTruck,
  FiCalendar,
  FiClock,
  FiTool,
  FiHash,
  FiTag,
  FiFileText,
  FiPackage,
  FiCheck,
  FiEdit3,
  FiSend,
} from "react-icons/fi";
import { getApiPrefix } from "../../utils/apiPrefix";
import api, { jobsAPI } from "../../services/api";
import { showSuccess, showError } from "../shared/NotificationContainer";

/*
 * Premium Service Job Card.
 * Brand colors: red #D71920, black #111, dark gray #444, light gray #F5F5F5.
 * Logo + faint watermark from Integration Settings, digital signature, jsPDF (no pricing).
 */

const C = {
  red: "#D71920",
  redRgb: [215, 25, 32],
  black: "#111111",
  blackRgb: [17, 17, 17],
  gray: "#444444",
  grayRgb: [68, 68, 68],
  light: "#F5F5F5",
  lightRgb: [245, 245, 245],
  border: "#E4E4E4",
  borderRgb: [228, 228, 228],
  white: "#FFFFFF",
  // toolbar chrome only
  primary: "#FF7A00",
  primaryHover: "#E56B00",
};

const FOOTER_LOCATIONS = [
  "Britannia Road, Mississauga",
  "Netherhart Road, Mississauga",
  "Waterloo",
  "Scarborough",
];
const PHONES = ["+1 437 989 0776", "437 353 3163", "742 588 0179"];
const WEBSITE = "www.tintexpress.ca";
const SOCIAL = "/tintexpress.ca";

const SERVICE_INFO_LEFT = [
  "Rear defroster lines risk damage during existing tint removal if any; not covered.",
  "Remove all personal belongings; not responsible for lost/damaged items.",
  "Dust infected, worn gaskets, scratches, uneven glass may cause visible particles (not warranty).",
  "$25 cleaning fee may apply if interior must be cleaned to perform any services.",
  "Dot matrix areas may show hazy/silvery border (normal cosmetic).",
  "Polarized sunglasses may show rainbow/wave patterns.",
  "Moisture from services may trigger temporary sensor warnings (2-4 days).",
  "Customer responsible for legal compliance (tint, lighting, aftermarket).",
  "No warranty when applying product over existing tint/film.",
  "Repainted panels, previous repairs (relevant to services), chips must be disclosed, not liable for further damage if not disclosed.",
];
const SERVICE_INFO_RIGHT = [
  "Follow all after-care instructions given by Tint express employee.",
  "Warranty requires proof of purchase (invoice/receipt).",
  "Removed stickers/decals may not reapply perfectly.",
  "Customers cannot stay inside/near vehicle during services due Safety and Insurance Compliances.",
  "Battery may drain while performing services; free boost provided if needed.",
  "Old/rusted clips or screws may break during disassembly.",
  "Vehicle electronic services are performed under 310K Certified Installer supervision; some installs may require wiring splices or alternate fuse connections.",
  "Manufacturer warranty considerations, if applicable, are governed by Canadian & Ontario laws; warranty coverage is not affected solely by the installation of aftermarket services. Tint Express is not involved in manufacturer or dealership warranty determinations.",
];

function statusMeta(status) {
  const s = String(status || "").toLowerCase();
  if (s.includes("complete")) return { label: "Completed", rgb: [22, 160, 90], bg: [230, 246, 238] };
  if (s.includes("progress") || s === "in_progress")
    return { label: "In Progress", rgb: [201, 120, 10], bg: [253, 243, 226] };
  return { label: "Pending", rgb: C.redRgb, bg: [251, 231, 232] };
}

/* ---------------- logo loading ---------------- */
function blobToLogo(blob) {
  if (!blob || blob.size === 0) return Promise.resolve(null);
  if (blob.type && blob.type.includes("application/json")) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL("image/png");

        const wm = document.createElement("canvas");
        wm.width = w;
        wm.height = h;
        const wctx = wm.getContext("2d");
        wctx.drawImage(img, 0, 0);
        const id = wctx.getImageData(0, 0, w, h);
        const px = id.data;
        for (let i = 0; i < px.length; i += 4) {
          const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          px[i] = px[i + 1] = px[i + 2] = g;
          px[i + 3] = Math.round(px[i + 3] * 0.1);
        }
        wctx.putImageData(id, 0, 0);

        URL.revokeObjectURL(url);
        resolve({ dataUrl, watermarkDataUrl: wm.toDataURL("image/png"), width: w, height: h });
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

async function imageUrlToLogo(src) {
  if (!src) return null;
  try {
    try {
      const res = await fetch(src, { mode: "cors", credentials: "omit" });
      if (res.ok) {
        const logo = await blobToLogo(await res.blob());
        if (logo) return logo;
      }
    } catch {
      /* try Image path */
    }
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);
          blobToLogo(
            (() => {
              const bin = atob(canvas.toDataURL("image/png").split(",")[1]);
              const arr = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
              return new Blob([arr], { type: "image/png" });
            })()
          ).then(resolve);
        } catch {
          resolve({
            dataUrl: src,
            watermarkDataUrl: src,
            width: img.naturalWidth || 200,
            height: img.naturalHeight || 100,
            external: true,
          });
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  } catch {
    return null;
  }
}

async function loadCompanyLogoDataUrl() {
  try {
    const prefix = getApiPrefix();
    const meta = await api.get(`/${prefix}/integration-settings/company-logo`);
    const data = meta.data?.data;
    if (!data?.hasLogo) return null;
    if (data.logoSource === "url" && data.logoUrl) return await imageUrlToLogo(data.logoUrl);
    try {
      const logoRes = await api.get(`/${prefix}/integration-settings/company-logo/file`, {
        responseType: "arraybuffer",
      });
      if (logoRes.data && logoRes.data.byteLength > 0) {
        const contentType = logoRes.headers["content-type"] || "image/png";
        if (String(contentType).includes("json")) return null;
        const logo = await blobToLogo(new Blob([logoRes.data], { type: contentType }));
        if (logo) return logo;
      }
    } catch {
      /* fall through */
    }
    if (data.logoUrl && data.logoUrl.startsWith("http")) return await imageUrlToLogo(data.logoUrl);
    return null;
  } catch (err) {
    console.error("Job card logo load failed:", err);
    return null;
  }
}

/* ---------------- jsPDF vector icons (no emoji) ---------------- */
function pdfIcon(doc, name, x, y, s, rgb) {
  const [r, g, b] = rgb;
  doc.setDrawColor(r, g, b);
  doc.setFillColor(r, g, b);
  doc.setLineWidth(0.35);
  const cx = x + s / 2;
  const cy = y + s / 2;
  switch (name) {
    case "user":
      doc.circle(cx, y + s * 0.32, s * 0.2, "S");
      doc.lines([[s * 0.5, 0], [0, s * 0.28], [-s * 0.5, 0], [0, -s * 0.28]], x + s * 0.25, y + s * 0.62, [1, 1], "S", true);
      break;
    case "phone":
      doc.roundedRect(x + s * 0.28, y + s * 0.1, s * 0.44, s * 0.8, s * 0.08, s * 0.08, "S");
      doc.line(x + s * 0.4, y + s * 0.78, x + s * 0.6, y + s * 0.78);
      break;
    case "car":
      doc.roundedRect(x + s * 0.1, y + s * 0.4, s * 0.8, s * 0.28, s * 0.06, s * 0.06, "S");
      doc.line(x + s * 0.25, y + s * 0.4, x + s * 0.35, y + s * 0.24);
      doc.line(x + s * 0.35, y + s * 0.24, x + s * 0.68, y + s * 0.24);
      doc.line(x + s * 0.68, y + s * 0.24, x + s * 0.78, y + s * 0.4);
      doc.circle(x + s * 0.3, y + s * 0.7, s * 0.08, "F");
      doc.circle(x + s * 0.7, y + s * 0.7, s * 0.08, "F");
      break;
    case "calendar":
      doc.roundedRect(x + s * 0.12, y + s * 0.18, s * 0.76, s * 0.7, s * 0.06, s * 0.06, "S");
      doc.line(x + s * 0.12, y + s * 0.38, x + s * 0.88, y + s * 0.38);
      doc.line(x + s * 0.32, y + s * 0.1, x + s * 0.32, y + s * 0.26);
      doc.line(x + s * 0.68, y + s * 0.1, x + s * 0.68, y + s * 0.26);
      break;
    case "clock":
      doc.circle(cx, cy, s * 0.38, "S");
      doc.line(cx, cy, cx, cy - s * 0.22);
      doc.line(cx, cy, cx + s * 0.16, cy);
      break;
    case "tool":
      doc.circle(x + s * 0.32, y + s * 0.32, s * 0.16, "S");
      doc.setLineWidth(0.7);
      doc.line(x + s * 0.42, y + s * 0.42, x + s * 0.82, y + s * 0.82);
      doc.setLineWidth(0.35);
      break;
    case "hash":
      doc.line(x + s * 0.35, y + s * 0.15, x + s * 0.25, y + s * 0.85);
      doc.line(x + s * 0.65, y + s * 0.15, x + s * 0.55, y + s * 0.85);
      doc.line(x + s * 0.15, y + s * 0.4, x + s * 0.85, y + s * 0.4);
      doc.line(x + s * 0.15, y + s * 0.62, x + s * 0.85, y + s * 0.62);
      break;
    case "tag":
      doc.lines([[s * 0.4, 0], [s * 0.28, s * 0.28], [-s * 0.4, s * 0.4], [-s * 0.28, -s * 0.28], [0, -s * 0.4]], x + s * 0.2, y + s * 0.18, [1, 1], "S", true);
      doc.circle(x + s * 0.34, y + s * 0.34, s * 0.05, "F");
      break;
    case "map":
      doc.circle(cx, y + s * 0.38, s * 0.26, "S");
      doc.circle(cx, y + s * 0.38, s * 0.09, "F");
      doc.line(cx - s * 0.18, y + s * 0.55, cx, y + s * 0.9);
      doc.line(cx + s * 0.18, y + s * 0.55, cx, y + s * 0.9);
      break;
    case "note":
      doc.roundedRect(x + s * 0.18, y + s * 0.12, s * 0.64, s * 0.76, s * 0.05, s * 0.05, "S");
      doc.line(x + s * 0.3, y + s * 0.34, x + s * 0.7, y + s * 0.34);
      doc.line(x + s * 0.3, y + s * 0.5, x + s * 0.7, y + s * 0.5);
      doc.line(x + s * 0.3, y + s * 0.66, x + s * 0.56, y + s * 0.66);
      break;
    case "box":
      doc.roundedRect(x + s * 0.14, y + s * 0.28, s * 0.72, s * 0.56, s * 0.04, s * 0.04, "S");
      doc.line(x + s * 0.14, y + s * 0.46, x + s * 0.86, y + s * 0.46);
      doc.line(cx, y + s * 0.46, cx, y + s * 0.84);
      break;
    case "pen":
      doc.line(x + s * 0.2, y + s * 0.8, x + s * 0.75, y + s * 0.25);
      doc.line(x + s * 0.75, y + s * 0.25, x + s * 0.85, y + s * 0.35);
      doc.line(x + s * 0.85, y + s * 0.35, x + s * 0.32, y + s * 0.88);
      doc.line(x + s * 0.2, y + s * 0.8, x + s * 0.32, y + s * 0.88);
      break;
    default:
      break;
  }
}

export default function ServiceJobCardModal({ onClose, jobCard, onSignatureSaved }) {
  const {
    customer = {},
    vehicle = {},
    technician = "",
    jobDate = "",
    locationName = "",
    jobNumber = "",
    status = "",
    services = [],
    skus = [],
    additionalNotes = "",
    vehicleCondition = "",
    companyName = "",
    jobId = null,
    customerEmail = null,
    signatureDataUrl: savedSignatureDataUrl = null,
  } = jobCard || {};

  const dateStr = jobDate || new Date().toLocaleDateString();
  const studioTitle = companyName || "TINT EXPRESS STUDIO";
  const st = statusMeta(status);
  const hasCustomerEmail = !!customerEmail;
  const signatureLocked = !!savedSignatureDataUrl;

  // Technician may arrive as an array (preferred, individual member names) or a
  // comma-separated string. Normalize + dedupe so the card can grow dynamically.
  const technicianList = (
    Array.isArray(technician)
      ? technician
      : String(technician || "").split(",")
  )
    .map((t) => String(t || "").trim())
    .filter(Boolean)
    .filter((t, i, arr) => arr.indexOf(t) === i);
  const technicianText = technicianList.length ? technicianList.join(", ") : "";

  const [logo, setLogo] = useState(null);
  const [logoLoading, setLogoLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [hasSignature, setHasSignature] = useState(!!savedSignatureDataUrl);
  const [notes, setNotes] = useState(additionalNotes || "");
  const [condition, setCondition] = useState(vehicleCondition || "");

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef(null);

  useEffect(() => {
    let active = true;
    setLogoLoading(true);
    loadCompanyLogoDataUrl().then((res) => {
      if (active) {
        setLogo(res);
        setLogoLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(ratio, ratio);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = 2;
    ctx.strokeStyle = C.black;

    if (!savedSignatureDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const cssW = rect.width;
      const cssH = rect.height;
      ctx.clearRect(0, 0, cssW, cssH);
      ctx.drawImage(img, 0, 0, cssW, cssH);
      setHasSignature(true);
    };
    img.src = savedSignatureDataUrl;
  }, [savedSignatureDataUrl]);

  const getPoint = useCallback((e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const startDraw = useCallback(
    (e) => {
      if (signatureLocked) return;
      e.preventDefault();
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture?.(e.pointerId);
      drawingRef.current = true;
      lastPtRef.current = getPoint(e);
    },
    [getPoint, signatureLocked]
  );

  const moveDraw = useCallback(
    (e) => {
      if (signatureLocked || !drawingRef.current) return;
      e.preventDefault();
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      const pt = getPoint(e);
      const last = lastPtRef.current;
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      lastPtRef.current = pt;
      if (!hasSignature) setHasSignature(true);
    },
    [getPoint, hasSignature, signatureLocked]
  );

  const endDraw = useCallback((e) => {
    drawingRef.current = false;
    lastPtRef.current = null;
    if (e && e.pointerId != null) canvasRef.current?.releasePointerCapture?.(e.pointerId);
  }, []);

  const clearSignature = useCallback(() => {
    if (signatureLocked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const ratio = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    setHasSignature(false);
  }, [signatureLocked]);

  const getSignatureDataUrl = useCallback(() => {
    if (!hasSignature) return null;
    if (savedSignatureDataUrl) return savedSignatureDataUrl;
    const src = canvasRef.current;
    if (!src) return null;
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0);
    return out.toDataURL("image/png");
  }, [hasSignature, savedSignatureDataUrl]);

  const persistSignatureIfNeeded = useCallback(async () => {
    if (!jobId || signatureLocked) return;
    const sig = getSignatureDataUrl();
    if (!sig) return;
    try {
      await jobsAPI.saveCustomerSignature(jobId, sig);
      onSignatureSaved?.(sig);
    } catch (err) {
      console.error("Failed to save job card signature:", err);
    }
  }, [jobId, signatureLocked, getSignatureDataUrl, onSignatureSaved]);

  const fitLogoSize = (maxW, maxH) => {
    if (!logo?.width || !logo?.height) return { dw: maxW, dh: maxH };
    const r = Math.min(maxW / logo.width, maxH / logo.height);
    return { dw: logo.width * r, dh: logo.height * r };
  };

  /* ---------------- PDF ---------------- */
  const buildPdfDoc = useCallback(() => {
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const W = 210;
      const H = 297;
      const M = 12;
      const cW = W - M * 2;
      const [rr, rg, rb] = C.redRgb;
      const [kr, kg, kb] = C.blackRgb;
      const [gr, gg, gb] = C.grayRgb;

      const roundRectFill = (x, yy, w, h, rad, rgb) => {
        doc.setFillColor(rgb[0], rgb[1], rgb[2]);
        doc.roundedRect(x, yy, w, h, rad, rad, "F");
      };
      const roundRectStroke = (x, yy, w, h, rad, rgb, lw = 0.3) => {
        doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
        doc.setLineWidth(lw);
        doc.roundedRect(x, yy, w, h, rad, rad, "S");
      };

      /* Header — red strip */
      const headerH = 30;
      roundRectFill(0, 0, W, headerH, 0, C.blackRgb);
      // Red angled block on the right 60%
      doc.setFillColor(rr, rg, rb);
      doc.triangle(W * 0.32, 0, W * 0.42, 0, W * 0.34, headerH);
      doc.rect(W * 0.4, 0, W * 0.6, headerH, "F");

      // Logo (left, on black)
      if (logo?.dataUrl && !logo.external) {
        const { dw, dh } = fitLogoSize(46, 20);
        try {
          doc.addImage(logo.dataUrl, "PNG", M, (headerH - dh) / 2, dw, dh, undefined, "FAST");
        } catch {
          /* ignore */
        }
      } else {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(13);
        doc.setTextColor(255, 255, 255);
        doc.text(studioTitle, M, headerH / 2 + 1);
      }

      // Title (on red)
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(22);
      doc.text("SERVICE JOB CARD", W - M, 14, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text("Vehicle Service Record", W - M, 20, { align: "right" });
      if (locationName) {
        doc.setFontSize(8);
        doc.text(String(locationName), W - M, 25.5, { align: "right" });
      }

      let y = headerH + 5;

      /* Job meta row: job no, date, status badge */
      const metaH = 11;
      roundRectStroke(M, y, cW, metaH, 2, C.borderRgb);
      const third = cW / 3;
      const metaCell = (icon, label, value, cx) => {
        pdfIcon(doc, icon, cx + 2, y + metaH / 2 - 2.4, 4.6, C.redRgb);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(gr, gg, gb);
        doc.text(label, cx + 8.5, y + 4.6);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(kr, kg, kb);
        doc.text(String(value || "-"), cx + 8.5, y + 9.2, { maxWidth: third - 12 });
      };
      metaCell("hash", "JOB NUMBER", jobNumber, M);
      doc.setDrawColor(C.borderRgb[0], C.borderRgb[1], C.borderRgb[2]);
      doc.line(M + third, y + 2, M + third, y + metaH - 2);
      metaCell("calendar", "DATE", dateStr, M + third);
      doc.line(M + third * 2, y + 2, M + third * 2, y + metaH - 2);
      // status badge
      pdfIcon(doc, "clock", M + third * 2 + 2, y + metaH / 2 - 2.4, 4.6, C.redRgb);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(gr, gg, gb);
      doc.text("STATUS", M + third * 2 + 8.5, y + 4.6);
      const badgeW = doc.getTextWidth(st.label) + 8;
      roundRectFill(M + third * 2 + 8.5, y + 6, badgeW, 4.8, 2.4, st.bg);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(st.rgb[0], st.rgb[1], st.rgb[2]);
      doc.text(st.label, M + third * 2 + 8.5 + badgeW / 2, y + 9.3, { align: "center" });

      y += metaH + 5;

      /* Watermark (behind body) */
      if (logo?.watermarkDataUrl && !logo.external) {
        try {
          const { dw, dh } = fitLogoSize(95, 55);
          if (typeof doc.setGState === "function" && doc.GState) {
            doc.setGState(doc.GState({ opacity: 0.06 }));
            doc.addImage(logo.watermarkDataUrl, "PNG", (W - dw) / 2, 150, dw, dh);
            doc.setGState(doc.GState({ opacity: 1 }));
          }
        } catch {
          /* ignore */
        }
      }

      /* Customer + Vehicle info cards */
      const gap = 6;
      const cardW = (cW - gap) / 2;
      const rowH = 6.6;
      const titleH = 7.5;
      const techLineH = 3.4;

      // Technician can hold several member names -> wrap onto multiple lines so
      // the row (and card) grows to fit them all.
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      const techWrapped = doc.splitTextToSize(technicianText || "-", cardW - 34);
      const techExtra = Math.max(0, techWrapped.length - 1) * techLineH;

      const custRows = [
        ["user", "Customer Name", customer.name || "-"],
        ["phone", "Phone", customer.phone || "-"],
        ["tool", "Technician", techWrapped],
        ["calendar", "Job Date", dateStr],
        ["clock", "Start Time", ""],
        ["clock", "End Time", ""],
      ];
      const vehRows = [
        ["car", "Make", vehicle.make || "-"],
        ["car", "Model", vehicle.model || "-"],
        ["calendar", "Year", vehicle.year || "-"],
        ["tag", "Plate Number", vehicle.plate || "-"],
      ];
      const custH = titleH + custRows.length * rowH + techExtra + 3;
      const vehH = titleH + vehRows.length * rowH + 3;
      const cardsH = Math.max(custH, vehH);

      const drawInfoCard = (x, title, rows) => {
        roundRectStroke(x, y, cardW, cardsH, 2.5, C.borderRgb);
        // header
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(rr, rg, rb);
        doc.text(title, x + 5, y + 6);
        doc.setDrawColor(C.borderRgb[0], C.borderRgb[1], C.borderRgb[2]);
        doc.setLineWidth(0.3);
        doc.line(x + 5, y + titleH - 1, x + cardW - 5, y + titleH - 1);
        let ry = y + titleH + 3;
        rows.forEach((r, i) => {
          const multi = Array.isArray(r[2]);
          const thisRowH = rowH + (multi ? Math.max(0, r[2].length - 1) * techLineH : 0);
          pdfIcon(doc, r[0], x + 5, ry - 3, 4.4, C.redRgb);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          doc.setTextColor(gr, gg, gb);
          doc.text(r[1], x + 11, ry - 0.6);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9.5);
          doc.setTextColor(kr, kg, kb);
          if (multi) {
            doc.text(r[2], x + cardW - 5, ry - 0.6, { align: "right", lineHeightFactor: 1.15 });
          } else {
            doc.text(String(r[2]), x + cardW - 5, ry - 0.6, { align: "right", maxWidth: cardW - 34 });
          }
          if (i < rows.length - 1) {
            doc.setDrawColor(238, 238, 238);
            doc.setLineWidth(0.2);
            doc.line(x + 5, ry + thisRowH - 4.4, x + cardW - 5, ry + thisRowH - 4.4);
          }
          ry += thisRowH;
        });
      };
      drawInfoCard(M, "CUSTOMER INFORMATION", custRows);
      drawInfoCard(M + cardW + gap, "VEHICLE INFORMATION", vehRows);
      y += cardsH + 5;

      /* Section title helper */
      const sectionTitle = (icon, title) => {
        pdfIcon(doc, icon, M, y - 3.2, 4.6, C.redRgb);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.setTextColor(kr, kg, kb);
        doc.text(title, M + 6.5, y + 0.6);
        doc.setDrawColor(rr, rg, rb);
        doc.setLineWidth(0.5);
        doc.line(M, y + 2.6, M + cW, y + 2.6);
        y += 7;
      };

      /* Services chips (3 columns) */
      sectionTitle("tool", "SERVICES");
      if (services.length === 0) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(150, 150, 150);
        doc.text("No services selected.", M + 2, y + 3);
        y += 8;
      } else {
        const cols = 3;
        const colGap = 4;
        const chipW = (cW - colGap * (cols - 1)) / cols;
        const chipH = 7;
        const vGap = 2.2;
        services.forEach((s, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const cx = M + col * (chipW + colGap);
          const cy = y + row * (chipH + vGap);
          roundRectStroke(cx, cy, chipW, chipH, 1.8, C.borderRgb);
          // filled red check box
          roundRectFill(cx + 2, cy + chipH / 2 - 1.8, 3.6, 3.6, 0.7, C.redRgb);
          doc.setDrawColor(255, 255, 255);
          doc.setLineWidth(0.55);
          doc.line(cx + 2.8, cy + chipH / 2, cx + 3.5, cy + chipH / 2 + 1);
          doc.line(cx + 3.5, cy + chipH / 2 + 1, cx + 5, cy + chipH / 2 - 1.2);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          doc.setTextColor(kr, kg, kb);
          const label = doc.splitTextToSize(String(s), chipW - 8.5)[0] || String(s);
          doc.text(label, cx + 7.5, cy + chipH / 2 + 1.3);
        });
        y += Math.ceil(services.length / cols) * (chipH + vGap) + 4;
      }

      /* Materials cards */
      if (skus.length > 0) {
        sectionTitle("box", "MATERIALS / SKU USED");
        const cols = 3;
        const colGap = 4;
        const mW = (cW - colGap * (cols - 1)) / cols;
        const mH = 12.5;
        const vGap = 3;
        skus.forEach((sk, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const cx = M + col * (mW + colGap);
          const cy = y + row * (mH + vGap);
          roundRectFill(cx, cy, mW, mH, 1.8, C.lightRgb);
          roundRectStroke(cx, cy, mW, mH, 1.8, C.borderRgb);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8.5);
          doc.setTextColor(rr, rg, rb);
          doc.text(String(sk.code || "-"), cx + 3, cy + 4.3, { maxWidth: mW - 6 });
          doc.setFont("helvetica", "normal");
          doc.setFontSize(7.5);
          doc.setTextColor(kr, kg, kb);
          const nm = doc.splitTextToSize(String(sk.name || ""), mW - 6)[0] || String(sk.name || "");
          doc.text(nm, cx + 3, cy + 8);
          if (sk.qty != null) {
            doc.setTextColor(gr, gg, gb);
            doc.setFontSize(7);
            doc.text(`Qty ${sk.qty}`, cx + 3, cy + 11);
          }
        });
        y += Math.ceil(skus.length / cols) * (mH + vGap) + 4;
      }

      /* Notes — two cards */
      const footerH = 26;
      const sigH = 20;
      sectionTitle("note", "NOTES");
      const notesH = 17;
      const drawNoteCard = (x, title, text) => {
        roundRectStroke(x, y, cardW, notesH, 2.2, C.borderRgb);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(rr, rg, rb);
        doc.text(title, x + 4, y + 4.5);
        doc.setDrawColor(238, 238, 238);
        doc.line(x + 4, y + 6.3, x + cardW - 4, y + 6.3);
        if (text && text.trim()) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          doc.setTextColor(kr, kg, kb);
          const wrapped = doc.splitTextToSize(text.trim(), cardW - 8);
          doc.text(wrapped.slice(0, 4), x + 4, y + 10);
        }
      };
      drawNoteCard(M, "ADDITIONAL SERVICE NOTES", notes);
      drawNoteCard(M + cardW + gap, "VEHICLE CONDITION / INSTRUCTIONS", condition);
      y += notesH + 4;

      /* Customer service information — two columns with red checks.
         Auto-size the font so the whole block always fits above the signature. */
      const infoColW = (cW - gap) / 2;
      const sigTop = H - footerH - sigH - 3;
      sectionTitle("note", "CUSTOMER SERVICE INFORMATION");
      const infoAvail = sigTop - y - 2;
      const measureInfo = (fs, lh, itemGap) => {
        doc.setFontSize(fs);
        const colH = (items) =>
          items.reduce(
            (h, t) => h + doc.splitTextToSize(t, infoColW - 7).length * lh + itemGap,
            0
          );
        return Math.max(colH(SERVICE_INFO_LEFT), colH(SERVICE_INFO_RIGHT));
      };
      const infoOptions = [
        [7, 2.8, 1.1],
        [6.6, 2.6, 0.9],
        [6.2, 2.45, 0.8],
        [5.8, 2.3, 0.7],
        [5.4, 2.15, 0.6],
        [5, 2.0, 0.5],
        [4.6, 1.85, 0.4],
      ];
      let [infoFs, lh, itemGap] = infoOptions[infoOptions.length - 1];
      for (const opt of infoOptions) {
        if (measureInfo(opt[0], opt[1], opt[2]) <= infoAvail) {
          [infoFs, lh, itemGap] = opt;
          break;
        }
      }
      const drawInfoCol = (items, x) => {
        let cy = y + 1;
        items.forEach((t) => {
          doc.setFillColor(rr, rg, rb);
          doc.circle(x + 1.3, cy - 0.9, 1.2, "F");
          doc.setDrawColor(255, 255, 255);
          doc.setLineWidth(0.35);
          doc.line(x + 0.75, cy - 0.9, x + 1.15, cy - 0.45);
          doc.line(x + 1.15, cy - 0.45, x + 1.9, cy - 1.45);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(infoFs);
          doc.setTextColor(gr, gg, gb);
          const wrapped = doc.splitTextToSize(t, infoColW - 7);
          doc.text(wrapped, x + 4, cy);
          cy += wrapped.length * lh + itemGap;
        });
        return cy;
      };
      drawInfoCol(SERVICE_INFO_LEFT, M);
      drawInfoCol(SERVICE_INFO_RIGHT, M + infoColW + gap);

      /* Signature area — anchored above footer so it stays on page 1 */
      y = sigTop;
      const sigCardW = (cW - gap) / 2;
      const sig = getSignatureDataUrl();
      // Customer signature
      roundRectStroke(M, y, sigCardW, sigH, 2.5, C.borderRgb);
      pdfIcon(doc, "pen", M + 4, y + 3.5, 4.4, C.redRgb);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(kr, kg, kb);
      doc.text("CUSTOMER SIGNATURE", M + 10, y + 7);
      if (sig) {
        try {
          doc.addImage(sig, "PNG", M + 6, y + 8, sigCardW - 12, 11);
        } catch {
          /* ignore */
        }
      }
      doc.setDrawColor(120);
      doc.setLineWidth(0.3);
      doc.line(M + 6, y + sigH - 4, M + sigCardW - 6, y + sigH - 4);

      // Right: date
      const rx = M + sigCardW + gap;
      roundRectStroke(rx, y, sigCardW, sigH, 2.5, C.borderRgb);
      pdfIcon(doc, "calendar", rx + 4, y + 3.5, 4.4, C.redRgb);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(kr, kg, kb);
      doc.text("DATE", rx + 10, y + 7);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      doc.setTextColor(kr, kg, kb);
      doc.text(dateStr, rx + 6, y + 15);
      doc.setDrawColor(120);
      doc.setLineWidth(0.3);
      doc.line(rx + 6, y + sigH - 4, rx + sigCardW - 6, y + sigH - 4);

      /* Footer — dark */
      const fY = H - footerH;
      roundRectFill(0, fY, W, footerH, 0, C.blackRgb);
      doc.setFillColor(rr, rg, rb);
      doc.rect(0, fY, W, 1.4, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.6);
      doc.setTextColor(230, 230, 230);
      const sep = 4;
      const markerW = 3.2;
      const widths = FOOTER_LOCATIONS.map((l) => doc.getTextWidth(l) + markerW);
      const totalW = widths.reduce((a, b) => a + b, 0) + sep * (FOOTER_LOCATIONS.length - 1);
      let lx = (W - totalW) / 2;
      const locY = fY + 7;
      FOOTER_LOCATIONS.forEach((loc, i) => {
        pdfIcon(doc, "map", lx - 0.5, locY - 3.4, 3.6, C.redRgb);
        doc.setTextColor(230, 230, 230);
        doc.text(loc, lx + markerW, locY);
        lx += widths[i] + sep;
      });
      doc.setFontSize(11);
      doc.setTextColor(255, 255, 255);
      doc.text(PHONES.join("    ·    "), W / 2, fY + 15, { align: "center" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(180, 180, 180);
      doc.text(`${WEBSITE}    |    ${SOCIAL}`, W / 2, fY + 21, { align: "center" });

      return doc;
  }, [
    logo,
    studioTitle,
    locationName,
    jobNumber,
    st,
    customer,
    vehicle,
    technicianText,
    dateStr,
    services,
    skus,
    notes,
    condition,
    getSignatureDataUrl,
  ]);

  const pdfFileBaseName = useCallback(() => {
    const safeName = (customer.name || "job-card").replace(/[^a-z0-9]+/gi, "_").slice(0, 40);
    return `JobCard_${safeName}`;
  }, [customer.name]);

  const handleDownload = useCallback(async () => {
    setDownloading(true);
    try {
      const doc = buildPdfDoc();
      doc.save(`${pdfFileBaseName()}.pdf`);
      await persistSignatureIfNeeded();
    } finally {
      setDownloading(false);
    }
  }, [buildPdfDoc, pdfFileBaseName, persistSignatureIfNeeded]);

  const handleSendEmail = useCallback(async () => {
    if (!jobId) {
      showError("Send failed", "Job id is missing for this job card.");
      return;
    }
    if (!hasCustomerEmail) {
      showError("No email", "No customer email on file for this job.");
      return;
    }
    setSendingEmail(true);
    try {
      const doc = buildPdfDoc();
      const dataUri = doc.output("datauristring");
      const pdfBase64 = dataUri.includes(",") ? dataUri.split(",")[1] : dataUri;
      const response = await jobsAPI.sendJobCardEmail(jobId, {
        pdfBase64,
        fileName: pdfFileBaseName(),
      });
      if (response.success) {
        showSuccess(
          "Job card sent",
          `Job card PDF emailed to ${response.to || customerEmail}`
        );
        await persistSignatureIfNeeded();
      } else {
        showError("Send failed", response.message || "Failed to send job card email");
      }
    } catch (err) {
      console.error("Error sending job card email:", err);
      showError(
        "Send failed",
        err.response?.data?.message || "Failed to send job card email"
      );
    } finally {
      setSendingEmail(false);
    }
  }, [
    jobId,
    hasCustomerEmail,
    customerEmail,
    buildPdfDoc,
    pdfFileBaseName,
    persistSignatureIfNeeded,
  ]);

  const handleClose = useCallback(async () => {
    await persistSignatureIfNeeded();
    onClose?.();
  }, [persistSignatureIfNeeded, onClose]);

  /* ---------------- Preview UI ---------------- */
  const customerRows = [
    [FiUser, "Customer Name", customer.name],
    [FiPhone, "Phone", customer.phone],
    [FiTool, "Technician", technicianText],
    [FiCalendar, "Job Date", dateStr],
    [FiClock, "Start Time", ""],
    [FiClock, "End Time", ""],
  ];
  const vehicleRows = [
    [FiTruck, "Make", vehicle.make],
    [FiTruck, "Model", vehicle.model],
    [FiCalendar, "Year", vehicle.year],
    [FiTag, "Plate Number", vehicle.plate],
  ];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.55)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        zIndex: 4000,
        padding: 20,
        overflowY: "auto",
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 14,
          width: "min(880px, 100%)",
          boxShadow: "0 24px 70px rgba(0,0,0,0.35)",
          overflow: "hidden",
        }}
      >
        {/* Toolbar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 18px",
            borderBottom: `1px solid ${C.border}`,
            position: "sticky",
            top: 0,
            background: "#fff",
            zIndex: 3,
          }}
        >
          <strong style={{ fontSize: 15, color: C.black }}>Service Job Card</strong>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {jobId && (
              <button
                onClick={handleSendEmail}
                disabled={!hasCustomerEmail || sendingEmail || downloading}
                title={
                  hasCustomerEmail
                    ? "Email job card PDF to customer"
                    : "No customer email on file"
                }
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  background: !hasCustomerEmail || sendingEmail ? "#9CA3AF" : "#2563EB",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  padding: "9px 16px",
                  fontWeight: 600,
                  cursor: !hasCustomerEmail || sendingEmail ? "not-allowed" : "pointer",
                  opacity: !hasCustomerEmail ? 0.65 : 1,
                }}
                onMouseEnter={(e) => {
                  if (!hasCustomerEmail || sendingEmail) return;
                  e.currentTarget.style.background = "#1D4ED8";
                }}
                onMouseLeave={(e) => {
                  if (!hasCustomerEmail || sendingEmail) return;
                  e.currentTarget.style.background = "#2563EB";
                }}
              >
                <FiSend /> {sendingEmail ? "Sending…" : "Send Email"}
              </button>
            )}
            <button
              onClick={handleDownload}
              disabled={downloading || sendingEmail}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: C.primary,
                color: "#fff",
                border: "none",
                borderRadius: 8,
                padding: "9px 16px",
                fontWeight: 600,
                cursor: downloading ? "default" : "pointer",
                opacity: downloading ? 0.7 : 1,
              }}
              onMouseEnter={(e) => {
                if (!downloading) e.currentTarget.style.background = C.primaryHover;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = C.primary;
              }}
            >
              <FiDownload /> {downloading ? "Preparing..." : "Download PDF"}
            </button>
            <button
              onClick={handleClose}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "#f5f5f5",
                color: "#444",
                border: "1px solid #e2e2e2",
                borderRadius: 8,
                padding: "9px 13px",
                cursor: "pointer",
              }}
            >
              <FiX /> Close
            </button>
          </div>
        </div>

        {/* Preview */}
        <div style={{ padding: 22, maxHeight: "calc(100vh - 150px)", overflowY: "auto", background: "#fbfbfb" }}>
          <div
            style={{
              position: "relative",
              background: "#fff",
              borderRadius: 12,
              border: `1px solid ${C.border}`,
              overflow: "hidden",
              boxShadow: "0 6px 24px rgba(0,0,0,0.06)",
            }}
          >
            {(logo?.watermarkDataUrl || logo?.dataUrl) && (
              <img
                src={logo.watermarkDataUrl || logo.dataUrl}
                alt=""
                aria-hidden
                style={{
                  position: "absolute",
                  top: "55%",
                  left: "50%",
                  transform: "translate(-50%, -50%)",
                  width: "50%",
                  maxWidth: 320,
                  opacity: logo.watermarkDataUrl ? 1 : 0.06,
                  pointerEvents: "none",
                  zIndex: 0,
                  objectFit: "contain",
                }}
              />
            )}

            {/* Header */}
            <div style={{ position: "relative", zIndex: 1, display: "flex", minHeight: 84 }}>
              <div
                style={{
                  background: C.black,
                  flexBasis: "38%",
                  display: "flex",
                  alignItems: "center",
                  padding: "0 20px",
                  clipPath: "polygon(0 0, 100% 0, 86% 100%, 0% 100%)",
                }}
              >
                {logo?.dataUrl ? (
                  <img
                    src={logo.dataUrl}
                    alt="Company logo"
                    style={{ maxHeight: 56, maxWidth: 150, objectFit: "contain" }}
                  />
                ) : logoLoading ? (
                  <span style={{ color: "#999", fontSize: 12 }}>Loading…</span>
                ) : (
                  <span style={{ color: "#fff", fontWeight: 800, fontSize: 16 }}>{studioTitle}</span>
                )}
              </div>
              <div
                style={{
                  background: C.red,
                  flexBasis: "62%",
                  flexGrow: 1,
                  color: "#fff",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  alignItems: "flex-end",
                  padding: "10px 22px",
                  marginLeft: -30,
                }}
              >
                <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: 0.5, lineHeight: 1 }}>
                  SERVICE JOB CARD
                </div>
                <div style={{ fontSize: 11, opacity: 0.92, marginTop: 4 }}>Vehicle Service Record</div>
                {locationName ? (
                  <div style={{ fontSize: 11, marginTop: 2, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <FiMapPin size={11} /> {locationName}
                  </div>
                ) : null}
              </div>
            </div>

            <div style={{ position: "relative", zIndex: 1, padding: 20 }}>
              {/* Job meta */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr 1fr",
                  border: `1px solid ${C.border}`,
                  borderRadius: 10,
                  overflow: "hidden",
                  marginBottom: 18,
                }}
              >
                <MetaCell icon={FiHash} label="JOB NUMBER" value={jobNumber || "-"} />
                <MetaCell icon={FiCalendar} label="DATE" value={dateStr} border />
                <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 8, borderLeft: `1px solid ${C.border}` }}>
                  <FiClock color={C.red} />
                  <div>
                    <div style={{ fontSize: 8.5, color: C.gray, letterSpacing: 0.5 }}>STATUS</div>
                    <span
                      style={{
                        display: "inline-block",
                        marginTop: 3,
                        padding: "2px 10px",
                        borderRadius: 20,
                        fontSize: 11,
                        fontWeight: 700,
                        color: `rgb(${st.rgb.join(",")})`,
                        background: `rgb(${st.bg.join(",")})`,
                      }}
                    >
                      {st.label}
                    </span>
                  </div>
                </div>
              </div>

              {/* Info cards */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 6 }}>
                <InfoCard title="CUSTOMER INFORMATION" rows={customerRows} />
                <InfoCard title="VEHICLE INFORMATION" rows={vehicleRows} />
              </div>

              {/* Services */}
              <SectionTitle icon={FiTool}>Services</SectionTitle>
              {services.length === 0 ? (
                <div style={{ color: "#999", fontSize: 13 }}>No services selected.</div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  {services.map((s, i) => (
                    <div
                      key={i}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        border: `1px solid ${C.border}`,
                        borderRadius: 8,
                        padding: "8px 10px",
                        background: "#fff",
                      }}
                    >
                      <span
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: 4,
                          background: C.red,
                          color: "#fff",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <FiCheck size={11} strokeWidth={3} />
                      </span>
                      <span style={{ fontSize: 12.5, color: C.black }}>{s}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Materials */}
              {skus.length > 0 && (
                <>
                  <SectionTitle icon={FiPackage}>Materials / SKU Used</SectionTitle>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                    {skus.map((sk, i) => (
                      <div
                        key={i}
                        style={{
                          background: C.light,
                          border: `1px solid ${C.border}`,
                          borderRadius: 10,
                          padding: "10px 12px",
                        }}
                      >
                        <div style={{ color: C.red, fontWeight: 800, fontSize: 13 }}>{sk.code || "-"}</div>
                        <div style={{ color: C.black, fontSize: 12, marginTop: 2 }}>{sk.name}</div>
                        {sk.qty != null && (
                          <div style={{ color: C.gray, fontSize: 11, marginTop: 3 }}>Qty {sk.qty}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Notes — two editable cards */}
              <SectionTitle icon={FiFileText}>Notes</SectionTitle>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <NoteCard
                  title="Additional Service Notes"
                  value={notes}
                  onChange={setNotes}
                  placeholder="Type any additional service notes…"
                />
                <NoteCard
                  title="Vehicle Condition / Instructions"
                  value={condition}
                  onChange={setCondition}
                  placeholder="Damage notes, special instructions…"
                />
              </div>

              {/* Customer service info */}
              <SectionTitle icon={FiFileText}>Customer Service Information</SectionTitle>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                {[SERVICE_INFO_LEFT, SERVICE_INFO_RIGHT].map((col, ci) => (
                  <div key={ci} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {col.map((t, i) => (
                      <div key={i} style={{ display: "flex", gap: 7, alignItems: "flex-start" }}>
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: "50%",
                            background: C.red,
                            color: "#fff",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                            marginTop: 1,
                          }}
                        >
                          <FiCheck size={9} strokeWidth={3} />
                        </span>
                        <span style={{ fontSize: 11, color: C.gray, lineHeight: 1.45 }}>{t}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              {/* Signature */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 20 }}>
                <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                    <FiEdit3 color={C.red} size={14} />
                    <span style={{ fontWeight: 800, fontSize: 12, color: C.black }}>CUSTOMER SIGNATURE</span>
                  </div>
                  <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, background: "#fff", position: "relative" }}>
                    <canvas
                      ref={canvasRef}
                      onPointerDown={startDraw}
                      onPointerMove={moveDraw}
                      onPointerUp={endDraw}
                      onPointerLeave={endDraw}
                      style={{
                        width: "100%",
                        height: 96,
                        touchAction: "none",
                        cursor: signatureLocked ? "default" : "crosshair",
                        display: "block",
                      }}
                    />
                    {!hasSignature && (
                      <span style={{ position: "absolute", left: 12, bottom: 8, color: "#bbb", fontSize: 12, pointerEvents: "none" }}>
                        Sign here (mouse or touch)
                      </span>
                    )}
                  </div>
                  {!signatureLocked && (
                    <button
                      onClick={clearSignature}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 8,
                        background: "transparent",
                        border: `1px solid ${C.border}`,
                        borderRadius: 6,
                        padding: "4px 10px",
                        fontSize: 12,
                        cursor: "pointer",
                        color: C.gray,
                      }}
                    >
                      <FiRotateCcw /> Clear
                    </button>
                  )}
                </div>
                <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, display: "flex", flexDirection: "column" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                    <FiCalendar color={C.red} size={14} />
                    <span style={{ fontWeight: 800, fontSize: 12, color: C.black }}>DATE</span>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      display: "flex",
                      alignItems: "flex-end",
                    }}
                  >
                    <div style={{ borderBottom: `1.5px solid ${C.black}`, paddingBottom: 8, fontSize: 16, fontWeight: 700, color: C.black, width: "100%" }}>
                      {dateStr}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div style={{ position: "relative", zIndex: 1, background: C.black, borderTop: `3px solid ${C.red}`, padding: "14px 16px", textAlign: "center" }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "6px 18px", color: "#e6e6e6", fontSize: 12 }}>
                {FOOTER_LOCATIONS.map((loc, i) => (
                  <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <FiMapPin size={12} color={C.red} /> {loc}
                  </span>
                ))}
              </div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#fff", fontWeight: 800, fontSize: 15, marginTop: 10 }}>
                <FiPhone size={14} color={C.red} /> {PHONES.join("    ·    ")}
              </div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#b8b8b8", fontSize: 12, marginTop: 6 }}>
                <FiGlobe size={12} /> {WEBSITE} &nbsp;|&nbsp; {SOCIAL}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetaCell({ icon: Icon, label, value, border }) {
  return (
    <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 8, borderLeft: border ? `1px solid ${C.border}` : "none" }}>
      <Icon color={C.red} />
      <div>
        <div style={{ fontSize: 8.5, color: C.gray, letterSpacing: 0.5 }}>{label}</div>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: C.black, marginTop: 2 }}>{value}</div>
      </div>
    </div>
  );
}

function InfoCard({ title, rows }) {
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px", background: "rgba(255,255,255,0.92)" }}>
      <div style={{ color: C.red, fontWeight: 800, fontSize: 12, letterSpacing: 0.4, paddingBottom: 8, borderBottom: `1px solid ${C.border}` }}>
        {title}
      </div>
      <div>
        {rows.map((r, i) => {
          const Icon = r[0];
          return (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 0",
                borderBottom: i < rows.length - 1 ? "1px solid #f0f0f0" : "none",
              }}
            >
              <Icon color={C.red} size={15} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 11.5, color: C.gray, minWidth: 92 }}>{r[1]}</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: C.black, marginLeft: "auto", textAlign: "right" }}>
                {r[2] || "—"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NoteCard({ title, value, onChange, placeholder }) {
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, minHeight: 78 }}>
      <div style={{ color: C.red, fontWeight: 800, fontSize: 11, letterSpacing: 0.3, paddingBottom: 6, borderBottom: "1px solid #f0f0f0", marginBottom: 8 }}>
        {title}
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        rows={3}
        style={{
          width: "100%",
          border: "none",
          outline: "none",
          resize: "vertical",
          fontSize: 12.5,
          lineHeight: 1.5,
          color: C.black,
          fontFamily: "inherit",
          background: "transparent",
          minHeight: 40,
        }}
      />
    </div>
  );
}

function SectionTitle({ icon: Icon, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "20px 0 12px", paddingBottom: 6, borderBottom: `2px solid ${C.red}` }}>
      <Icon color={C.red} size={16} />
      <span style={{ fontWeight: 800, fontSize: 14, color: C.black, textTransform: "uppercase", letterSpacing: 0.4 }}>
        {children}
      </span>
    </div>
  );
}
