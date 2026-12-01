const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { authenticateToken } = require('../middleware/auth');
const manualsController = require('../controllers/manualsController');

// Ensure temp uploads directory exists
const TEMP_DIR = path.join(__dirname, '..', 'uploads', 'temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, TEMP_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  // Only allow PDF files
  if (file.mimetype === 'application/pdf') {
    cb(null, true);
  } else {
    cb(new Error('Only PDF files are allowed'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit
  }
});

// Error handler for multer
const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File size must be less than 50MB'
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message
    });
  } else if (err) {
    return res.status(400).json({
      success: false,
      message: err.message || 'Error uploading file'
    });
  }
  next();
};

// Routes
// GET /api/:tier/manuals - Get all manuals for the company
router.get('/', authenticateToken, manualsController.getAllManuals);

// POST /api/:tier/manuals/upload - Upload a new manual (Tier 1/1A only)
router.post(
  '/upload',
  authenticateToken,
  upload.single('file'),
  handleMulterError,
  manualsController.uploadManual
);

// GET /api/:tier/manuals/:id/download - Download a manual
router.get('/:id/download', authenticateToken, manualsController.downloadManual);

// DELETE /api/:tier/manuals/:id - Delete a manual (Tier 1/1A only)
router.delete('/:id', authenticateToken, manualsController.deleteManual);

module.exports = router;

