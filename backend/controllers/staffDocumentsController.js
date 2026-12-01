const path = require("path");
const fs = require("fs");
const archiver = require("archiver");
const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../utils/pg");
const {
  createNotification,
  NOTIFICATION_TYPES,
  SEVERITY,
  notifyTierAudience,
} = require("../utils/notificationHelper");

const UPLOAD_BASE = path.join(__dirname, "..", "uploads", "staff-documents");

if (!fs.existsSync(UPLOAD_BASE)) {
  fs.mkdirSync(UPLOAD_BASE, { recursive: true });
}

async function rebuildStaffZip(companyId, staffId) {
  const staffDir = path.join(UPLOAD_BASE, companyId, String(staffId));
  const zipPath = path.join(staffDir, `${staffId}_documents.zip`);

  const { data: docs } = await query(
    `SELECT file_name, original_file_name, document_type FROM staff_documents
     WHERE company_id = $1 AND staff_id = $2`,
    [companyId, staffId]
  );

  if (!docs || docs.length === 0) {
    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
    return null;
  }

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    output.on("close", () => resolve(zipPath));
    archive.on("error", (err) => reject(err));
    archive.pipe(output);

    for (const doc of docs) {
      const filePath = path.join(staffDir, doc.file_name);
      if (fs.existsSync(filePath)) {
        const folderName = doc.document_type || "general";
        archive.file(filePath, { name: `${folderName}/${doc.original_file_name}` });
      }
    }

    archive.finalize();
  });
}

exports.uploadOwnDocuments = async (req, res) => {
  try {
    const { id: userId, companyId } = req.user;

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: "No files uploaded" });
    }

    const { data: staff, error: staffErr } = await queryOne(
      `SELECT id, first_name, last_name FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffErr || !staff) {
      return res.status(404).json({ success: false, message: "Staff record not found" });
    }

    const staffDir = path.join(UPLOAD_BASE, companyId, String(staff.id));
    if (!fs.existsSync(staffDir)) {
      fs.mkdirSync(staffDir, { recursive: true });
    }

    let docTypes = [];
    try {
      docTypes = JSON.parse(req.body.document_types || "[]");
    } catch {
      docTypes = [];
    }

    const documents = [];
    for (let i = 0; i < req.files.length; i++) {
      const file = req.files[i];
      const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`;
      const destPath = path.join(staffDir, uniqueName);
      fs.renameSync(file.path, destPath);

      const docType = (docTypes[i] || req.body.document_type || "general").toString();

      const { data: doc, error: insertErr } = await insert("staff_documents", {
        company_id: companyId,
        staff_id: staff.id,
        document_name: file.originalname.replace(/\.[^/.]+$/, ""),
        original_file_name: file.originalname,
        file_name: uniqueName,
        file_path: path.relative(path.join(__dirname, ".."), destPath).replace(/\\/g, "/"),
        file_size: file.size,
        mime_type: file.mimetype,
        document_type: docType,
        description: req.body.description || "",
        uploaded_by: userId,
        uploaded_by_name: `${staff.first_name} ${staff.last_name}`.trim(),
      });

      if (insertErr) throw insertErr;
      documents.push(doc);
    }

    await rebuildStaffZip(companyId, staff.id);

    res.json({
      success: true,
      message: `${documents.length} document(s) uploaded and compressed successfully`,
      documents,
    });
  } catch (err) {
    console.error("Error uploading own documents:", err);
    res.status(500).json({ success: false, message: "Failed to upload documents", error: err.message });
  }
};

exports.getOwnDocuments = async (req, res) => {
  try {
    const { id: userId, companyId } = req.user;

    const { data: staff } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (!staff) {
      return res.json({ success: true, documents: [] });
    }

    const { data: docs, error } = await query(
      `SELECT * FROM staff_documents
       WHERE company_id = $1 AND staff_id = $2
       ORDER BY created_at DESC`,
      [companyId, staff.id]
    );

    if (error) throw error;

    res.json({ success: true, documents: docs || [] });
  } catch (err) {
    console.error("Error fetching own documents:", err);
    res.status(500).json({ success: false, message: "Failed to fetch documents", error: err.message });
  }
};

exports.viewOwnDocument = async (req, res) => {
  try {
    const { id: userId, companyId } = req.user;
    const { documentId } = req.params;

    const { data: staff } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (!staff) {
      return res.status(404).json({ success: false, message: "Staff not found" });
    }

    const { data: doc, error: fetchErr } = await queryOne(
      `SELECT * FROM staff_documents
       WHERE id = $1 AND staff_id = $2 AND company_id = $3`,
      [documentId, staff.id, companyId]
    );

    if (fetchErr || !doc) {
      return res.status(404).json({ success: false, message: "Document not found" });
    }

    let filePath = path.join(UPLOAD_BASE, companyId, String(doc.staff_id), doc.file_name);
    if (!fs.existsSync(filePath) && doc.file_path) {
      const legacyPath = path.join(__dirname, "..", doc.file_path);
      if (fs.existsSync(legacyPath)) filePath = legacyPath;
    }
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: "File not found on server" });
    }

    res.setHeader("Content-Type", doc.mime_type);
    res.setHeader("Content-Disposition", `inline; filename="${doc.original_file_name}"`);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
  } catch (err) {
    console.error("Error viewing document:", err);
    res.status(500).json({ success: false, message: "Failed to view document", error: err.message });
  }
};

exports.downloadOwnDocumentsZip = async (req, res) => {
  try {
    const { id: userId, companyId } = req.user;

    const { data: staff, error: staffErr } = await queryOne(
      `SELECT id, first_name, last_name FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffErr || !staff) {
      return res.status(404).json({ success: false, message: "Staff record not found" });
    }

    const { data: docs, error } = await query(
      `SELECT * FROM staff_documents WHERE company_id = $1 AND staff_id = $2`,
      [companyId, staff.id]
    );

    if (error) throw error;

    if (!docs || docs.length === 0) {
      return res.status(404).json({ success: false, message: "No documents found to download" });
    }

    const staffName = `${staff.first_name}_${staff.last_name}`.replace(/\s+/g, "_");

    const masterZipPath = path.join(UPLOAD_BASE, companyId, String(staff.id), `${staff.id}_documents.zip`);
    if (fs.existsSync(masterZipPath)) {
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${staffName}_my_documents.zip"`);
      const readStream = fs.createReadStream(masterZipPath);
      readStream.pipe(res);
      return;
    }

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${staffName}_my_documents.zip"`);

    const archive = archiver("zip", { zlib: { level: 9 } });
    archive.on("error", (err) => { throw err; });
    archive.pipe(res);

    for (const doc of docs) {
      const filePath = path.join(UPLOAD_BASE, companyId, String(doc.staff_id), doc.file_name);
      if (fs.existsSync(filePath)) {
        const folderName = doc.document_type || "general";
        archive.file(filePath, { name: `${folderName}/${doc.original_file_name}` });
      }
    }

    await archive.finalize();
  } catch (err) {
    console.error("Error downloading own documents:", err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: "Failed to download documents", error: err.message });
    }
  }
};

exports.deleteOwnDocument = async (req, res) => {
  try {
    const { id: userId, companyId } = req.user;
    const { documentId } = req.params;

    const { data: staff } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (!staff) {
      return res.status(404).json({ success: false, message: "Staff not found" });
    }

    const { data: doc, error: fetchErr } = await queryOne(
      `SELECT * FROM staff_documents
       WHERE id = $1 AND staff_id = $2 AND company_id = $3`,
      [documentId, staff.id, companyId]
    );

    if (fetchErr || !doc) {
      return res.status(404).json({ success: false, message: "Document not found" });
    }

    const filePath = path.join(UPLOAD_BASE, companyId, String(doc.staff_id), doc.file_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    const { error: delErr } = await remove("staff_documents", "id = $1", [documentId]);

    if (delErr) throw delErr;

    await rebuildStaffZip(companyId, staff.id);

    res.json({ success: true, message: "Document deleted successfully" });
  } catch (err) {
    console.error("Error deleting document:", err);
    res.status(500).json({ success: false, message: "Failed to delete document", error: err.message });
  }
};

exports.getStaffDocuments = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { staffId } = req.params;

    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;

    const { data: targetStaff, error: staffErr } = await queryOne(
      `SELECT id, tier_level, first_name, last_name FROM staff WHERE id = $1 AND company_id = $2`,
      [staffId, companyId]
    );

    if (staffErr || !targetStaff) {
      return res.status(404).json({ success: false, message: "Staff not found" });
    }

    const fetchDocs = async () => {
      const { data: docs, error } = await query(
        `SELECT * FROM staff_documents
         WHERE company_id = $1 AND staff_id = $2
         ORDER BY created_at DESC`,
        [companyId, staffId]
      );
      if (error) throw error;
      return docs || [];
    };

    if (effectiveTier === 1) {
      const docs = await fetchDocs();
      return res.json({ success: true, documents: docs, access: "full" });
    }

    if ((effectiveTier === 2 || effectiveTier === 3) && (targetStaff.tier_level === 4 || targetStaff.tier_level === 5)) {
      const docs = await fetchDocs();
      return res.json({ success: true, documents: docs, access: "full" });
    }

    if (effectiveTier === 2 || effectiveTier === 3) {
      const { data: accessReq } = await query(
        `SELECT * FROM document_access_requests
         WHERE company_id = $1 AND requested_by = $2 AND target_staff_id = $3 AND status = 'approved'
         ORDER BY approved_at DESC LIMIT 1`,
        [companyId, req.user.id, staffId]
      );

      if (accessReq && accessReq.length > 0) {
        const docs = await fetchDocs();
        return res.json({ success: true, documents: docs, access: "approved" });
      }

      const { data: pendingReq } = await query(
        `SELECT * FROM document_access_requests
         WHERE company_id = $1 AND requested_by = $2 AND target_staff_id = $3 AND status = 'pending'
         LIMIT 1`,
        [companyId, req.user.id, staffId]
      );

      if (pendingReq && pendingReq.length > 0) {
        return res.json({ success: true, documents: [], access: "pending", message: "Access request pending approval" });
      }

      return res.json({
        success: true,
        documents: [],
        access: "restricted",
        message: "You need to request access to view this staff member's documents",
      });
    }

    return res.status(403).json({ success: false, message: "Access denied" });
  } catch (err) {
    console.error("Error fetching staff documents:", err);
    res.status(500).json({ success: false, message: "Failed to fetch documents", error: err.message });
  }
};

exports.downloadStaffDocumentsZip = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { staffId } = req.params;
    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;

    const { data: targetStaff, error: staffErr } = await queryOne(
      `SELECT id, tier_level, first_name, last_name FROM staff WHERE id = $1 AND company_id = $2`,
      [staffId, companyId]
    );

    if (staffErr || !targetStaff) {
      return res.status(404).json({ success: false, message: "Staff not found" });
    }

    let hasAccess = false;
    if (effectiveTier === 1) {
      hasAccess = true;
    } else if ((effectiveTier === 2 || effectiveTier === 3) && (targetStaff.tier_level === 4 || targetStaff.tier_level === 5)) {
      hasAccess = true;
    } else if (effectiveTier === 2 || effectiveTier === 3) {
      const { data: accessReq } = await query(
        `SELECT id FROM document_access_requests
         WHERE company_id = $1 AND requested_by = $2 AND target_staff_id = $3 AND status = 'approved'
         LIMIT 1`,
        [companyId, req.user.id, staffId]
      );
      hasAccess = accessReq && accessReq.length > 0;
    }

    if (!hasAccess) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const { data: docs, error } = await query(
      `SELECT * FROM staff_documents WHERE company_id = $1 AND staff_id = $2`,
      [companyId, staffId]
    );

    if (error) throw error;

    if (!docs || docs.length === 0) {
      return res.status(404).json({ success: false, message: "No documents found for this staff member" });
    }

    const staffName = `${targetStaff.first_name}_${targetStaff.last_name}`.replace(/\s+/g, "_");

    const masterZipPath = path.join(UPLOAD_BASE, companyId, String(staffId), `${staffId}_documents.zip`);
    if (fs.existsSync(masterZipPath)) {
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${staffName}_documents.zip"`);
      const readStream = fs.createReadStream(masterZipPath);
      readStream.pipe(res);
      return;
    }

    const zipName = `${staffName}_documents.zip`;
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${zipName}"`);

    const archive = archiver("zip", { zlib: { level: 9 } });
    archive.on("error", (err) => { throw err; });
    archive.pipe(res);

    for (const doc of docs) {
      const filePath = path.join(UPLOAD_BASE, companyId, String(staffId), doc.file_name);
      if (fs.existsSync(filePath)) {
        const folderName = doc.document_type || "general";
        archive.file(filePath, { name: `${folderName}/${doc.original_file_name}` });
      }
    }

    await archive.finalize();
  } catch (err) {
    console.error("Error downloading staff documents:", err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: "Failed to download documents", error: err.message });
    }
  }
};

exports.requestDocumentAccess = async (req, res) => {
  try {
    const { id: userId, companyId, tierLevel } = req.user;
    const { staffId } = req.params;
    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;

    if (effectiveTier !== 2 && effectiveTier !== 3) {
      return res.status(403).json({ success: false, message: "Only Tier 2/3 can request document access" });
    }

    const { data: targetStaff, error: staffErr } = await queryOne(
      `SELECT id, tier_level, first_name, last_name FROM staff WHERE id = $1 AND company_id = $2`,
      [staffId, companyId]
    );

    if (staffErr || !targetStaff) {
      return res.status(404).json({ success: false, message: "Staff not found" });
    }

    if (targetStaff.tier_level === 4 || targetStaff.tier_level === 5) {
      return res.status(400).json({ success: false, message: "You already have direct access to Tier 4/5 documents" });
    }

    const { data: existing } = await query(
      `SELECT id FROM document_access_requests
       WHERE company_id = $1 AND requested_by = $2 AND target_staff_id = $3 AND status = 'pending'
       LIMIT 1`,
      [companyId, userId, staffId]
    );

    if (existing && existing.length > 0) {
      return res.status(400).json({ success: false, message: "You already have a pending request for this staff member" });
    }

    const { data: requester } = await queryOne(
      `SELECT name FROM users WHERE id = $1`,
      [userId]
    );

    const { data: request, error: insertErr } = await insert("document_access_requests", {
      company_id: companyId,
      requested_by: userId,
      requested_by_name: requester?.name || "Unknown",
      requested_by_tier: tierLevel,
      target_staff_id: staffId,
      target_staff_name: `${targetStaff.first_name} ${targetStaff.last_name}`.trim(),
      target_staff_tier: targetStaff.tier_level,
    });

    if (insertErr) throw insertErr;

    const accessMessage = `${requester?.name || "A user"} (Tier ${tierLevel}) has requested access to documents for ${targetStaff.first_name} ${targetStaff.last_name}`;
    const adminNotif = await notifyTierAudience({
      companyId,
      targetTierLevels: [1, 11],
      type: NOTIFICATION_TYPES.SYSTEM_ALERT,
      message: accessMessage,
      severity: SEVERITY.MEDIUM,
      actionLink: "/tier1/staff-documents",
    });
    if (!adminNotif.success) {
      console.warn("Document access request notification failed:", adminNotif.error);
    }

    res.json({ success: true, message: "Document access request submitted", request });
  } catch (err) {
    console.error("Error requesting document access:", err);
    res.status(500).json({ success: false, message: "Failed to submit request", error: err.message });
  }
};

exports.getDocumentAccessRequests = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;

    if (effectiveTier !== 1) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const { data: requests, error } = await query(
      `SELECT * FROM document_access_requests
       WHERE company_id = $1
       ORDER BY created_at DESC`,
      [companyId]
    );

    if (error) throw error;

    res.json({ success: true, requests: requests || [] });
  } catch (err) {
    console.error("Error fetching access requests:", err);
    res.status(500).json({ success: false, message: "Failed to fetch requests", error: err.message });
  }
};

exports.handleDocumentAccessRequest = async (req, res) => {
  try {
    const { id: userId, companyId, tierLevel } = req.user;
    const { requestId } = req.params;
    const { action, rejection_reason } = req.body;
    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;

    if (effectiveTier !== 1) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    if (!["approved", "rejected"].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action. Use "approved" or "rejected"' });
    }

    const { data: approver } = await queryOne(
      `SELECT name FROM users WHERE id = $1`,
      [userId]
    );

    const updateData = {
      status: action,
      approved_by: userId,
      approved_by_name: approver?.name || "Unknown",
      approved_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (action === "rejected" && rejection_reason) {
      updateData.rejection_reason = rejection_reason;
    }

    const { data: updated, error } = await updateOne(
      "document_access_requests",
      updateData,
      "id = $1 AND company_id = $2",
      [requestId, companyId]
    );

    if (error) throw error;

    if (!updated) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    const statusText = action === "approved" ? "approved" : "rejected";
    const responseResult = await createNotification({
      companyId,
      userId: updated.requested_by,
      type: NOTIFICATION_TYPES.SYSTEM_ALERT,
      message: `Your request to access documents for ${updated.target_staff_name} has been ${statusText}${action === "rejected" && rejection_reason ? `: ${rejection_reason}` : ""}`,
      severity: action === "approved" ? SEVERITY.LOW : SEVERITY.MEDIUM,
      actionLink: "/tier1/staff-documents",
    });
    if (!responseResult.success) {
      console.warn("Document access response notification failed:", responseResult.error);
    }

    res.json({ success: true, message: `Request ${statusText} successfully`, request: updated });
  } catch (err) {
    console.error("Error handling access request:", err);
    res.status(500).json({ success: false, message: "Failed to process request", error: err.message });
  }
};
