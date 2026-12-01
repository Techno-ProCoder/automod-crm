const path = require('path');
const fs = require('fs');

let sharp = null;
try {
  sharp = require('sharp');
} catch (err) {
  console.warn('⚠️ Sharp not available for SKU images - files will be saved without compression');
}

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'sku-images');

function ensureSkuImagesDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function getCompanySkuImagesDir(companyId) {
  ensureSkuImagesDir();
  const companyDir = path.join(UPLOADS_DIR, String(companyId));
  if (!fs.existsSync(companyDir)) {
    fs.mkdirSync(companyDir, { recursive: true });
  }
  return companyDir;
}

function resolveSkuImagePath(companyId, imageFileName) {
  if (!companyId || !imageFileName) return null;
  const filePath = path.join(getCompanySkuImagesDir(companyId), imageFileName);
  return fs.existsSync(filePath) ? filePath : null;
}

function safeUnlinkSync(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (e) {
    console.warn('Could not delete SKU image file:', e.message);
  }
}

function deleteSkuImageFile(companyId, imageFileName) {
  const filePath = resolveSkuImagePath(companyId, imageFileName);
  if (filePath) {
    safeUnlinkSync(filePath);
  }
}

function buildSkuImageFileName(skuId) {
  return `sku_${skuId}_${Date.now()}.jpg`;
}

async function saveCompressedSkuImage(tempPath, companyId, skuId) {
  const companyDir = getCompanySkuImagesDir(companyId);
  const fileName = buildSkuImageFileName(skuId);
  const finalPath = path.join(companyDir, fileName);

  if (sharp) {
    try {
      await sharp(tempPath)
        .rotate()
        .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 75, progressive: true })
        .toFile(finalPath);
    } catch (err) {
      console.error('SKU image compression error:', err.message);
      fs.copyFileSync(tempPath, finalPath);
    }
  } else {
    fs.copyFileSync(tempPath, finalPath);
  }

  safeUnlinkSync(tempPath);
  return fileName;
}

module.exports = {
  UPLOADS_DIR,
  getCompanySkuImagesDir,
  resolveSkuImagePath,
  deleteSkuImageFile,
  saveCompressedSkuImage,
  safeUnlinkSync,
};
