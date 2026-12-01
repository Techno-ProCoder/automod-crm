/**
 * Resolve company logo on disk for PDF generation.
 * Prefer companies.logo_file_path when it exists; otherwise use the same layout as
 * companyLogoController: uploads/company-logos/{companyId}/{logo_file_name}.
 */
const path = require("path");
const fs = require("fs");
const axios = require("axios");

let sharp = null;
try {
  sharp = require("sharp");
} catch (_) {
  /* optional */
}

const COMPANY_LOGOS_DIR = path.join(__dirname, "..", "uploads", "company-logos");

const PDFKIT_IMAGE_FETCH_HEADERS = {
  Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
  "User-Agent": "Mozilla/5.0 (compatible; CarCRM-PDF/1.0)",
};

function isJpegOrPngBuffer(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8) return true;
  const pngSig = [0x89, 0x50, 0x4e, 0x47];
  return pngSig.every((b, i) => buf[i] === b);
}

/**
 * PDFKit only renders JPEG/PNG reliably. Normalize any logo bytes/path to a PNG buffer.
 */
async function toPdfKitImageBuffer({ path: filePath, buffer }) {
  if (!filePath && !buffer) return null;

  if (sharp) {
    try {
      const pipeline = filePath ? sharp(filePath) : sharp(buffer);
      return await pipeline.rotate().png().toBuffer();
    } catch (e) {
      console.error("toPdfKitImageBuffer:", e.message);
      return null;
    }
  }

  if (buffer && isJpegOrPngBuffer(buffer)) return buffer;
  if (filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if ([".jpg", ".jpeg", ".png"].includes(ext)) {
      return fs.readFileSync(filePath);
    }
  }
  return null;
}

function resolveCompanyLogoAbsolutePath(company, companyId) {
  if (!company) return null;
  const fp = (company.logo_file_path || "").trim();
  if (fp && fs.existsSync(fp)) return fp;
  const cid = companyId != null ? companyId : company.id;
  if (company.logo_file_name && cid) {
    const alt = path.join(COMPANY_LOGOS_DIR, String(cid), company.logo_file_name);
    if (fs.existsSync(alt)) return alt;
  }
  return null;
}

/**
 * companies.name, then common keys in companies.settings JSON.
 */
function resolveCompanyDisplayName(company) {
  if (!company) return null;
  const n = (company.name || "").trim();
  if (n) return n;
  const s = company.settings;
  if (s && typeof s === "object" && !Array.isArray(s)) {
    for (const key of ["business_name", "company_name", "display_name", "legal_name", "brand_name"]) {
      const v = s[key];
      if (v != null && String(v).trim()) return String(v).trim();
    }
  }
  return null;
}

/**
 * Visible company title on invoice-style PDFs (matches invoicePdfController header).
 */
function getInvoiceStyleCompanyDisplayName(company) {
  if (!company) return "Company Name";
  const n = (company.name || "").trim();
  return n || "Company Name";
}

/**
 * PDF metadata Author field (matches invoicePdfController doc.info.Author).
 */
function getInvoiceStylePdfAuthorName(company) {
  if (!company) return "Company";
  const n = (company.name || "").trim();
  return n || "Company";
}

/**
 * Logo for pdfkit: local file (integration upload or resolved path), else remote logo_url.
 * Always returns a PDFKit-safe PNG/JPEG buffer when possible (WebP/SVG/GIF URLs are converted via sharp).
 */
async function loadCompanyLogoForPdf(company, companyId) {
  const empty = { path: null, buffer: null };

  const diskPath = resolveCompanyLogoAbsolutePath(company, companyId);
  if (diskPath) {
    const buffer = await toPdfKitImageBuffer({ path: diskPath });
    return buffer ? { path: null, buffer } : empty;
  }

  const url = (company?.logo_url || "").trim();
  if (!url || !/^https?:\/\//i.test(url)) return empty;

  try {
    const res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 15000,
      maxRedirects: 5,
      maxContentLength: 5 * 1024 * 1024,
      headers: PDFKIT_IMAGE_FETCH_HEADERS,
      validateStatus: (s) => s >= 200 && s < 400,
    });

    const raw = Buffer.from(res.data);
    if (!raw.length) return empty;

    const contentType = String(res.headers["content-type"] || "")
      .split(";")[0]
      .trim()
      .toLowerCase();

    const buffer = await toPdfKitImageBuffer({ buffer: raw });
    if (buffer) return { path: null, buffer };

    if (
      contentType &&
      !contentType.startsWith("image/") &&
      contentType !== "application/octet-stream"
    ) {
      console.error(
        "loadCompanyLogoForPdf: URL did not return a usable image (content-type:",
        contentType,
        ")"
      );
    } else {
      console.error("loadCompanyLogoForPdf: could not decode image from URL");
    }
    return empty;
  } catch (e) {
    console.error("loadCompanyLogoForPdf:", e.message);
    return empty;
  }
}

module.exports = {
  COMPANY_LOGOS_DIR,
  resolveCompanyLogoAbsolutePath,
  resolveCompanyDisplayName,
  getInvoiceStyleCompanyDisplayName,
  getInvoiceStylePdfAuthorName,
  loadCompanyLogoForPdf,
  toPdfKitImageBuffer,
};
