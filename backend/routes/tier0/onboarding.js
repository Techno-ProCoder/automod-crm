const express = require("express");
const router = express.Router();
const multer = require("multer");
const {
  downloadTemplate,
  previewFile,
  processOnboarding,
  getTemplateInfo,
  processCompanyOnly,
  processOnboardingStep,
  exportOnboardingData,
  listOnboardingData,
} = require("../../controllers/tier0/onboardingController");
const { protect, restrictTo } = require("../../middleware/auth");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB per file
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only .xlsx and .xls files are allowed"), false);
    }
  },
});

router.use(protect);
router.use(restrictTo(0));

router.get("/templates/info", getTemplateInfo);
router.get("/templates/:type", downloadTemplate);

router.post("/preview", upload.single("file"), previewFile);

router.post("/company", upload.single("company"), processCompanyOnly);

router.post("/step", upload.single("file"), processOnboardingStep);

router.get("/export/:type", exportOnboardingData);

router.get("/data/:type", listOnboardingData);

router.post(
  "/process",
  upload.fields([
    { name: "company", maxCount: 1 },
    { name: "locations", maxCount: 1 },
    { name: "staff", maxCount: 1 },
    { name: "sku", maxCount: 1 },
    { name: "expertise", maxCount: 1 },
    { name: "services", maxCount: 1 },
  ]),
  processOnboarding
);

module.exports = router;
