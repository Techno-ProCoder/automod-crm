const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const { authenticateToken, requirePermission } = require("../middleware/auth");
const controller = require("../controllers/staffDocumentsController");

const TEMP_DIR = path.join(__dirname, "..", "uploads", "temp");
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, TEMP_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`File type ${file.mimetype} not allowed. Accepted: PDF, images, Word, Excel`), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 25 * 1024 * 1024, files: 10 },
});

const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ success: false, message: "File too large. Max 25MB per file" });
    }
    if (err.code === "LIMIT_FILE_COUNT") {
      return res.status(400).json({ success: false, message: "Too many files. Max 10 per upload" });
    }
    return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
  }
  if (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
  next();
};

router.use(authenticateToken);

// Own profile document routes
router.post(
  "/my-documents/upload",
  requirePermission("profile", "update"),
  upload.array("documents", 10),
  handleMulterError,
  controller.uploadOwnDocuments
);

router.get(
  "/my-documents",
  requirePermission("profile", "read"),
  controller.getOwnDocuments
);

router.get(
  "/my-documents/download-zip",
  requirePermission("profile", "read"),
  controller.downloadOwnDocumentsZip
);

router.get(
  "/my-documents/:documentId/view",
  requirePermission("profile", "read"),
  controller.viewOwnDocument
);

router.delete(
  "/my-documents/:documentId",
  requirePermission("profile", "update"),
  controller.deleteOwnDocument
);

// Admin/manager routes for viewing staff documents
router.get(
  "/staff/:staffId/documents",
  requirePermission("staff", "read"),
  controller.getStaffDocuments
);

router.get(
  "/staff/:staffId/documents/download-zip",
  requirePermission("staff", "read"),
  controller.downloadStaffDocumentsZip
);

// Document access request routes
router.post(
  "/staff/:staffId/request-access",
  requirePermission("staff", "read"),
  controller.requestDocumentAccess
);

router.get(
  "/access-requests",
  requirePermission("staff", "read"),
  controller.getDocumentAccessRequests
);

router.put(
  "/access-requests/:requestId",
  requirePermission("staff", "update"),
  controller.handleDocumentAccessRequest
);

module.exports = router;
