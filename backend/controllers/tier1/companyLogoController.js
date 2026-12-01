const { queryOne, updateOne } = require("../../utils/pg");
const path = require("path");
const fs = require("fs");

const UPLOADS_DIR = path.join(__dirname, "..", "..", "uploads", "company-logos");
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  console.log("📁 Created company logos upload directory:", UPLOADS_DIR);
}

const FILE_LOGO_API_PATH = "/api/tier1/integration-settings/company-logo/file";

function isValidLogoUrl(url) {
  const trimmed = (url || "").trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function companyHasUploadedLogoFile(company, companyId) {
  if (!company?.logo_file_name) return false;
  const storedPath = (company.logo_file_path || "").trim();
  if (storedPath && fs.existsSync(storedPath)) return true;
  const altPath = path.join(UPLOADS_DIR, String(companyId), company.logo_file_name);
  return fs.existsSync(altPath);
}

async function deleteCompanyLogoFileFromDisk(company, companyId) {
  if (!company) return;
  const cid = companyId ?? company.id;
  const paths = new Set();
  const stored = (company.logo_file_path || "").trim();
  if (stored) paths.add(stored);
  if (company.logo_file_name && cid) {
    paths.add(path.join(UPLOADS_DIR, String(cid), company.logo_file_name));
  }
  for (const p of paths) {
    if (p && fs.existsSync(p)) {
      try {
        fs.unlinkSync(p);
      } catch (e) {
        console.warn("Could not delete logo file:", e.message);
      }
    }
  }
}

const LOGO_FILE_COLUMNS_NULL = {
  logo_file_name: null,
  logo_original_name: null,
  logo_file_path: null,
  logo_file_size: null,
  logo_mime_type: null,
};

const getCompanyLogo = async (req, res) => {
  try {
    const { companyId } = req.user;
    if (!companyId) {
      return res.status(400).json({ success: false, message: "Company ID is required" });
    }

    const { data: company, error } = await queryOne(
      `SELECT id, name, logo_url, logo_file_name, logo_original_name, logo_file_path, logo_updated_at
       FROM companies WHERE id = $1`,
      [companyId]
    );
    if (error) {
      console.error("Error fetching company:", error);
      return res.status(500).json({ success: false, message: "Failed to fetch company information" });
    }

    const externalLogoUrl = (company?.logo_url || "").trim();
    const hasFileLogo = companyHasUploadedLogoFile(company, companyId);
    const hasUrlLogo = isValidLogoUrl(externalLogoUrl);
    const hasLogo = hasFileLogo || hasUrlLogo;

    let logoSource = null;
    let logoUrl = null;
    if (hasFileLogo) {
      logoSource = "file";
      logoUrl = FILE_LOGO_API_PATH;
    } else if (hasUrlLogo) {
      logoSource = "url";
      logoUrl = externalLogoUrl;
    }

    return res.status(200).json({
      success: true,
      data: {
        hasLogo,
        logoSource,
        logoUrl,
        logoFileName: hasFileLogo ? company?.logo_original_name || null : hasUrlLogo ? "Image link" : null,
        logoUpdatedAt: company?.logo_updated_at || null,
      },
    });
  } catch (err) {
    console.error("Get company logo error:", err);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const uploadCompanyLogo = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;

    if (tierLevel !== 1 && tierLevel !== 11) {
      if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(403).json({ success: false, message: "Only Tier 1 or Tier 1A users can upload company logo" });
    }
    if (!companyId) {
      if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, message: "Company ID is required" });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded" });
    }

    const companyDir = path.join(UPLOADS_DIR, companyId);
    if (!fs.existsSync(companyDir)) fs.mkdirSync(companyDir, { recursive: true });

    const { data: existingCompany } = await queryOne(
      `SELECT logo_file_name, logo_file_path FROM companies WHERE id = $1`,
      [companyId]
    );
    if (existingCompany?.logo_file_path && fs.existsSync(existingCompany.logo_file_path)) {
      try {
        fs.unlinkSync(existingCompany.logo_file_path);
      } catch (e) {
        console.warn("Could not delete old logo file:", e.message);
      }
    }

    const fileExtension = path.extname(req.file.originalname).toLowerCase();
    const uniqueFileName = `logo_${companyId}_${Date.now()}${fileExtension}`;
    const finalPath = path.join(companyDir, uniqueFileName);
    fs.renameSync(req.file.path, finalPath);

    const { data: updatedCompany, error } = await updateOne(
      "companies",
      {
        logo_file_name: uniqueFileName,
        logo_original_name: req.file.originalname,
        logo_file_path: finalPath,
        logo_file_size: req.file.size,
        logo_mime_type: req.file.mimetype,
        logo_url: null,
        logo_updated_at: new Date().toISOString(),
        logo_updated_by: userId,
      },
      "id = $1",
      [companyId]
    );

    if (error) {
      console.error("Error updating company logo in database:", error);
      if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
      return res.status(500).json({
        success: false,
        message: "Failed to save company logo. Make sure the logo columns exist in the companies table.",
        error: error.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Company logo uploaded successfully",
      data: {
        logoFileName: req.file.originalname,
        logoUrl: "/api/tier1/integration-settings/company-logo/file",
        logoUpdatedAt: updatedCompany.logo_updated_at,
      },
    });
  } catch (err) {
    console.error("Upload company logo error:", err);
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const getCompanyLogoFile = async (req, res) => {
  try {
    const { companyId } = req.user;
    if (!companyId) {
      return res.status(400).json({ success: false, message: "Company ID is required" });
    }

    const { data: company, error } = await queryOne(
      `SELECT logo_url, logo_file_name, logo_file_path, logo_mime_type, logo_original_name
       FROM companies WHERE id = $1`,
      [companyId]
    );
    if (error || !company) {
      return res.status(404).json({ success: false, message: "Company logo not found" });
    }

    let filePath = (company.logo_file_path || "").trim();
    if (!filePath || !fs.existsSync(filePath)) {
      if (company.logo_file_name) {
        const altPath = path.join(UPLOADS_DIR, String(companyId), company.logo_file_name);
        if (fs.existsSync(altPath)) filePath = altPath;
      }
    }

    if (filePath && fs.existsSync(filePath)) {
      const mimeType = company.logo_mime_type || "image/png";
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Cache-Control", "public, max-age=3600");
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    const externalUrl = (company.logo_url || "").trim();
    if (isValidLogoUrl(externalUrl)) {
      return res.redirect(302, externalUrl);
    }

    return res.status(404).json({ success: false, message: "Company logo not found" });
  } catch (err) {
    console.error("Get company logo file error:", err);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const setCompanyLogoUrl = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;

    if (tierLevel !== 1 && tierLevel !== 11) {
      return res.status(403).json({ success: false, message: "Only Tier 1 or Tier 1A users can update company logo" });
    }
    if (!companyId) {
      return res.status(400).json({ success: false, message: "Company ID is required" });
    }

    const logoUrl = (req.body?.logoUrl ?? req.body?.logo_url ?? "").trim();
    if (!isValidLogoUrl(logoUrl)) {
      return res.status(400).json({ success: false, message: "Please provide a valid http or https image URL" });
    }

    const { data: existingCompany, error: fetchError } = await queryOne(
      `SELECT id, logo_file_path, logo_file_name FROM companies WHERE id = $1`,
      [companyId]
    );
    if (fetchError) {
      console.error("Error fetching company:", fetchError);
      return res.status(500).json({ success: false, message: "Failed to fetch company information" });
    }

    await deleteCompanyLogoFileFromDisk(existingCompany, companyId);

    const { data: updatedCompany, error } = await updateOne(
      "companies",
      {
        ...LOGO_FILE_COLUMNS_NULL,
        logo_url: logoUrl,
        logo_updated_at: new Date().toISOString(),
        logo_updated_by: userId,
      },
      "id = $1",
      [companyId]
    );

    if (error) {
      console.error("Error saving company logo URL:", error);
      return res.status(500).json({ success: false, message: "Failed to save company logo URL" });
    }

    return res.status(200).json({
      success: true,
      message: "Company logo link saved successfully",
      data: {
        logoSource: "url",
        logoUrl: updatedCompany.logo_url,
        logoUpdatedAt: updatedCompany.logo_updated_at,
      },
    });
  } catch (err) {
    console.error("Set company logo URL error:", err);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const deleteCompanyLogo = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;

    if (tierLevel !== 1 && tierLevel !== 11) {
      return res.status(403).json({ success: false, message: "Only Tier 1 or Tier 1A users can delete company logo" });
    }
    if (!companyId) {
      return res.status(400).json({ success: false, message: "Company ID is required" });
    }

    const { data: company, error: fetchError } = await queryOne(
      `SELECT id, logo_file_path, logo_file_name FROM companies WHERE id = $1`,
      [companyId]
    );
    if (fetchError) {
      console.error("Error fetching company:", fetchError);
      return res.status(500).json({ success: false, message: "Failed to fetch company information" });
    }

    await deleteCompanyLogoFileFromDisk(company);

    const { error: updateError } = await updateOne(
      "companies",
      {
        ...LOGO_FILE_COLUMNS_NULL,
        logo_url: null,
        logo_updated_at: null,
        logo_updated_by: null,
      },
      "id = $1",
      [companyId]
    );

    if (updateError) {
      console.error("Error updating company:", updateError);
      return res.status(500).json({ success: false, message: "Failed to remove logo from database" });
    }

    return res.status(200).json({ success: true, message: "Company logo deleted successfully" });
  } catch (err) {
    console.error("Delete company logo error:", err);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

module.exports = {
  getCompanyLogo,
  uploadCompanyLogo,
  getCompanyLogoFile,
  setCompanyLogoUrl,
  deleteCompanyLogo,
};
