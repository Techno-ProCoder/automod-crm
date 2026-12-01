const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const router = express.Router();
const controller = require("../controllers/companyExpensesController");
const { authenticateToken, requirePermission } = require("../middleware/auth");

const TEMP = path.join(__dirname, "..", "uploads", "temp");
if (!fs.existsSync(TEMP)) {
  fs.mkdirSync(TEMP, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, TEMP),
  filename: (req, file, cb) => {
    const suffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `exp-bill-${suffix}${path.extname(file.originalname)}`);
  },
});

const allowedMime = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const billUpload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (allowedMime.has(file.mimetype)) return cb(null, true);
    cb(new Error("Only PDF or image bills (JPEG, PNG, WebP, GIF) are allowed."));
  },
});

const uploadBillMiddleware = (req, res, next) => {
  billUpload.single("bill")(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ success: false, message: "Bill file must be 15MB or smaller" });
      }
      return res.status(400).json({ success: false, message: err.message || "Upload failed" });
    }
    next();
  });
};

router.use(authenticateToken);

router.get("/", requirePermission("invoices", "read"), controller.list);
router.post("/", requirePermission("invoices", "create"), controller.create);

router.post(
  "/:id/bill",
  requirePermission("invoices", "update"),
  uploadBillMiddleware,
  controller.uploadBill
);

router.get("/:id/bill/file", requirePermission("invoices", "read"), controller.downloadBill);

router.put("/:id", requirePermission("invoices", "update"), controller.update);
router.delete("/:id", requirePermission("invoices", "delete"), controller.remove);

module.exports = router;
