const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { promisify } = require("util");

const gzipAsync = promisify(zlib.gzip);

let sharp = null;
try {
  sharp = require("sharp");
} catch (_) {
  /* optional */
}

const UPLOADS_ROOT = path.join(__dirname, "..", "uploads", "company_expenses");

function expenseBillDir(companyId, expenseId) {
  return path.join(UPLOADS_ROOT, String(companyId), String(expenseId));
}

/**
 * @returns {{ absolutePath: string, storedFileName: string, mimeType: string, storageFormat: string, size: number }}
 */
async function saveCompressedBill(tempPath, originalName, mimeType, companyId, expenseId) {
  await fs.promises.mkdir(expenseBillDir(companyId, expenseId), { recursive: true });

  const dir = expenseBillDir(companyId, expenseId);
  const base = "bill";
  const lowerMime = (mimeType || "").toLowerCase();
  const nameLower = (originalName || "").toLowerCase();
  const isPdf = lowerMime === "application/pdf" || nameLower.endsWith(".pdf");
  const isImage =
    lowerMime.startsWith("image/") &&
    ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"].includes(lowerMime);

  if (!isPdf && !isImage) {
    throw new Error("Only PDF or image bills (JPEG, PNG, WebP, GIF) are allowed.");
  }

  if (isImage && sharp) {
    const outPath = path.join(dir, `${base}.jpg`);
    await sharp(tempPath)
      .rotate()
      .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, progressive: true, mozjpeg: true })
      .toFile(outPath);
    const st = await fs.promises.stat(outPath);
    return {
      absolutePath: outPath,
      storedFileName: path.basename(outPath),
      mimeType: "image/jpeg",
      storageFormat: "jpeg_compressed",
      size: st.size,
    };
  }

  if (isImage && !sharp) {
    const ext = path.extname(originalName) || ".bin";
    const outPath = path.join(dir, `${base}${ext}`);
    await fs.promises.copyFile(tempPath, outPath);
    const st = await fs.promises.stat(outPath);
    return {
      absolutePath: outPath,
      storedFileName: path.basename(outPath),
      mimeType: mimeType || "application/octet-stream",
      storageFormat: "copy",
      size: st.size,
    };
  }

  // PDF: gzip on disk (lossless; PDFs often compress further)
  const buf = await fs.promises.readFile(tempPath);
  const gz = await gzipAsync(buf, { level: zlib.constants.Z_BEST_COMPRESSION });
  const outPath = path.join(dir, `${base}.pdf.gz`);
  await fs.promises.writeFile(outPath, gz);
  const st = await fs.promises.stat(outPath);
  return {
    absolutePath: outPath,
    storedFileName: path.basename(outPath),
    mimeType: "application/pdf",
    storageFormat: "gzip_pdf",
    size: st.size,
  };
}

function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {
    /* ignore */
  }
}

/** Remove stored bill file for an expense row (single file in folder). */
function removeBillFiles(row) {
  if (row?.bill_file_path) safeUnlink(row.bill_file_path);
  try {
    if (row?.company_id && row?.id) {
      const dir = expenseBillDir(row.company_id, row.id);
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch (_) {
    /* ignore */
  }
}

/**
 * Stream bill to HTTP response (gunzip PDF storage when needed).
 */
function pipeBillToResponse(row, res) {
  const filePath = row.bill_file_path;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: "Bill file not found" });
  }

  const downloadName = row.bill_original_name || row.bill_file_name || "bill";
  const mime = row.bill_mime_type || "application/octet-stream";

  res.setHeader("Content-Type", mime);
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
  res.setHeader("Cache-Control", "private, max-age=3600");

  if (row.bill_storage_format === "gzip_pdf") {
    const read = fs.createReadStream(filePath);
    const gunzip = zlib.createGunzip();
    gunzip.on("error", () => {
      if (!res.writableEnded) res.destroy();
    });
    read.on("error", () => {
      if (!res.writableEnded) res.destroy();
    });
    read.pipe(gunzip).pipe(res);
    return;
  }

  fs.createReadStream(filePath).pipe(res);
}

module.exports = {
  UPLOADS_ROOT,
  expenseBillDir,
  saveCompressedBill,
  removeBillFiles,
  pipeBillToResponse,
  safeUnlink,
};
