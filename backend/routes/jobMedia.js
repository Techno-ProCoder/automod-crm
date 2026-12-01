const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { authenticateToken } = require('../middleware/auth');
const jobMediaController = require('../controllers/jobMediaController');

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

// File filter for images and videos
const fileFilter = (req, file, cb) => {
  // Allow images
  const imageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif'];
  // Allow videos
  const videoTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo', 'video/mpeg', 'video/3gpp', 'video/x-m4v'];
  
  if (imageTypes.includes(file.mimetype) || videoTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`Invalid file type: ${file.mimetype}. Only images (JPEG, PNG, GIF, WebP, HEIC) and videos (MP4, WebM, MOV, AVI) are allowed.`), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB limit per file
    files: 10 // Maximum 10 files per upload
  }
});

// Error handler for multer
const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File size must be less than 100MB'
      });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({
        success: false,
        message: 'Maximum 10 files can be uploaded at once'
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

// POST /api/:tier/jobs/:jobId/media/upload - Upload media files for a job
router.post(
  '/:jobId/media/upload',
  authenticateToken,
  upload.array('files', 10),
  handleMulterError,
  jobMediaController.uploadJobMedia
);

// GET /api/:tier/jobs/:jobId/media/download-zip - Download all media as ZIP
router.get(
  '/:jobId/media/download-zip',
  authenticateToken,
  jobMediaController.downloadJobMediaZip
);

// GET /api/:tier/jobs/:jobId/media - Get all media for a job
router.get(
  '/:jobId/media',
  authenticateToken,
  jobMediaController.getJobMedia
);

// GET /api/:tier/jobs/:jobId/media/:mediaId - Get/download a specific media file
router.get(
  '/:jobId/media/:mediaId',
  authenticateToken,
  jobMediaController.getMediaFile
);

// DELETE /api/:tier/jobs/:jobId/media/:mediaId - Delete a media file
router.delete(
  '/:jobId/media/:mediaId',
  authenticateToken,
  jobMediaController.deleteJobMedia
);

module.exports = router;
