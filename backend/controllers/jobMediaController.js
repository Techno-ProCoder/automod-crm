const { query, queryOne, insert, remove } = require('../utils/pg');
const { isStaffTaggedOnJob } = require('../utils/jobStageStepHelpers');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const archiver = require('archiver');

let sharp = null;
try {
  sharp = require('sharp');
  console.log('📸 Sharp image processing library loaded successfully');
} catch (err) {
  console.warn('⚠️ Sharp not available - images will be saved without compression');
}

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'jobDetails');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  console.log('📁 Created jobDetails upload directory:', UPLOADS_DIR);
}

const compressImage = async (inputPath, outputPath, mimeType) => {
  if (!sharp) {
    console.log('Sharp not available, copying file directly');
    fs.copyFileSync(inputPath, outputPath);
    return true;
  }

  try {
    const image = sharp(inputPath);
    const metadata = await image.metadata();

    const maxDimension = 1920;
    let resizeOptions = {};
    if (metadata.width > maxDimension || metadata.height > maxDimension) {
      if (metadata.width > metadata.height) {
        resizeOptions = { width: maxDimension };
      } else {
        resizeOptions = { height: maxDimension };
      }
    }

    if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
      await image.resize(resizeOptions).jpeg({ quality: 80, progressive: true }).toFile(outputPath);
    } else if (mimeType === 'image/png') {
      await image.resize(resizeOptions).png({ compressionLevel: 8, progressive: true }).toFile(outputPath);
    } else if (mimeType === 'image/webp') {
      await image.resize(resizeOptions).webp({ quality: 80 }).toFile(outputPath);
    } else {
      fs.copyFileSync(inputPath, outputPath);
    }

    return true;
  } catch (error) {
    console.error('Image compression error:', error);
    fs.copyFileSync(inputPath, outputPath);
    return false;
  }
};

const safeUnlinkSync = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (e) {
    if (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'ENOENT') {
      console.warn('⚠️ Could not delete temp file (file may be locked on Windows):', filePath);
    } else {
      throw e;
    }
  }
};

const generateFileName = (jobId, stepType, originalName) => {
  const ext = path.extname(originalName).toLowerCase();
  const timestamp = Date.now();
  const random = crypto.randomBytes(4).toString('hex');
  const sanitizedStepType = (stepType || 'general').replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  return `${jobId}_${sanitizedStepType}_${timestamp}_${random}${ext}`;
};

/**
 * Rebuild the master zip for a job. Organises files by step_type folder inside.
 * Path: uploads/jobDetails/{companyId}/{jobId}/{jobId}_media.zip
 */
async function rebuildJobMediaZip(companyId, jobId) {
  const jobDir = path.join(UPLOADS_DIR, companyId, String(jobId));
  const zipPath = path.join(jobDir, `${jobId}_media.zip`);

  const { data: mediaItems } = await query(
    `SELECT file_name, original_file_name, step_type, file_path FROM job_media
     WHERE company_id = $1 AND job_id = $2`,
    [companyId, jobId]
  );

  if (!mediaItems || mediaItems.length === 0) {
    if (fs.existsSync(zipPath)) safeUnlinkSync(zipPath);
    return null;
  }

  if (!fs.existsSync(jobDir)) {
    fs.mkdirSync(jobDir, { recursive: true });
  }

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 6 } });

    output.on('close', () => resolve(zipPath));
    output.on('error', (err) => reject(err));
    archive.on('error', (err) => reject(err));
    archive.pipe(output);

    for (const item of mediaItems) {
      const filePath = item.file_path && fs.existsSync(item.file_path)
        ? item.file_path
        : path.join(jobDir, item.file_name);

      if (fs.existsSync(filePath)) {
        const stepFolder = (item.step_type || 'general').replace(/[^a-zA-Z0-9_]/g, '_');
        archive.file(filePath, { name: `${stepFolder}/${item.original_file_name}` });
      }
    }

    archive.finalize();
  });
}

/**
 * Upload media files for a job step
 */
const uploadJobMedia = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { jobId: jobIdParam } = req.params;
    const { step_type, description } = req.body;

    const jobId = parseInt(jobIdParam, 10);

    console.log('📤 uploadJobMedia - Request received:', {
      jobId, jobIdParam, step_type, filesCount: req.files?.length, companyId, userId
    });

    if (!jobId || isNaN(jobId)) {
      console.error('❌ Invalid Job ID:', jobIdParam);
      return res.status(400).json({ success: false, message: 'Valid Job ID is required' });
    }

    if (!req.files || req.files.length === 0) {
      console.error('❌ No files in request');
      return res.status(400).json({ success: false, message: 'No files uploaded' });
    }

    console.log('📁 Files received:', req.files.map(f => ({ name: f.originalname, size: f.size, mimetype: f.mimetype })));

    const { data: job, error: jobError } = await queryOne(
      `SELECT id, job_code, company_id, location_id, assigned_staff_ids, stages FROM jobs
       WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    console.log('🔍 Job lookup result:', { found: !!job, error: jobError?.message });

    if (jobError || !job) {
      console.error('❌ Job not found:', { jobId, companyId, error: jobError });
      req.files.forEach(file => safeUnlinkSync(file.path));
      return res.status(404).json({ success: false, message: 'Job not found' });
    }

    const { data: staff } = await queryOne(
      `SELECT id, first_name, last_name FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    const staffId = staff?.id || null;
    const staffName = staff ? `${staff.first_name || ''} ${staff.last_name || ''}`.trim() : 'Unknown';

    const isAssigned = staffId != null && (await isStaffTaggedOnJob(job, staffId, null));

    const tierLevel = req.user.tierLevel ?? req.user.tier_level;
    const userLocationId = req.user.locationId || req.user.location_id;
    const stepTypeNorm = String(step_type || "general").toLowerCase();
    const isTier8Driver =
      tierLevel === 8 &&
      userLocationId &&
      job.location_id &&
      String(job.location_id) === String(userLocationId);
    const isDriverInspectionUpload =
      isTier8Driver && ["entry", "exit"].includes(stepTypeNorm);

    if (isTier8Driver && !["entry", "exit"].includes(stepTypeNorm)) {
      req.files.forEach((file) => safeUnlinkSync(file.path));
      return res.status(403).json({
        success: false,
        message: "Driver tier may only upload entry or exit inspection images.",
      });
    }

    if (!isAssigned && !isDriverInspectionUpload) {
      req.files.forEach(file => safeUnlinkSync(file.path));
      return res.status(403).json({ success: false, message: 'You must be assigned to this job to upload media.' });
    }

    const jobDir = path.join(UPLOADS_DIR, companyId, String(jobId));
    console.log('📂 Creating directory:', jobDir);
    if (!fs.existsSync(jobDir)) {
      fs.mkdirSync(jobDir, { recursive: true });
    }

    const uploadedFiles = [];
    const errors = [];

    for (const file of req.files) {
      try {
        console.log('🔄 Processing file:', file.originalname, 'mimetype:', file.mimetype);

        const isImage = file.mimetype.startsWith('image/');
        const isVideo = file.mimetype.startsWith('video/');

        if (!isImage && !isVideo) {
          console.warn('⚠️ Invalid file type:', file.mimetype);
          errors.push({ file: file.originalname, error: 'Invalid file type. Only images and videos are allowed.' });
          safeUnlinkSync(file.path);
          continue;
        }

        const uniqueFileName = generateFileName(jobId, step_type, file.originalname);
        const finalPath = path.join(jobDir, uniqueFileName);
        console.log('📝 Generated filename:', uniqueFileName);

        if (isImage) {
          console.log('🖼️ Compressing image...');
          await compressImage(file.path, finalPath, file.mimetype);
          if (file.path !== finalPath) safeUnlinkSync(file.path);
        } else {
          console.log('🎬 Moving video file...');
          fs.renameSync(file.path, finalPath);
        }

        if (!fs.existsSync(finalPath)) {
          console.error('❌ File not created at:', finalPath);
          errors.push({ file: file.originalname, error: 'Failed to save file to disk' });
          continue;
        }

        const stats = fs.statSync(finalPath);
        console.log('✅ File saved, size:', stats.size);

        const insertData = {
          company_id: companyId,
          location_id: locationId || job.location_id || null,
          job_id: jobId,
          step_type: step_type || 'general',
          file_name: uniqueFileName,
          original_file_name: file.originalname,
          file_path: finalPath,
          file_size: stats.size,
          mime_type: file.mimetype,
          media_type: isImage ? 'image' : 'video',
          description: description || null,
          uploaded_by_staff_id: staffId,
          uploaded_by_name: staffName
        };

        console.log('💾 Inserting to database:', { job_id: insertData.job_id, file_name: insertData.file_name });

        const { data: mediaRecord, error: insertError } = await insert('job_media', insertData);

        if (insertError) {
          console.error('❌ Database insert error:', insertError);
          safeUnlinkSync(finalPath);
          errors.push({ file: file.originalname, error: `Database error: ${insertError.message}` });
          continue;
        }

        console.log('✅ Media record created:', mediaRecord.id);

        uploadedFiles.push({
          id: mediaRecord.id,
          file_name: uniqueFileName,
          original_file_name: file.originalname,
          file_size: stats.size,
          mime_type: file.mimetype,
          media_type: isImage ? 'image' : 'video',
          step_type: step_type || 'general',
          url: `/api/jobs/${jobId}/media/${mediaRecord.id}`
        });

      } catch (fileError) {
        console.error('❌ Error processing file:', file.originalname, fileError);
        errors.push({ file: file.originalname, error: fileError.message });
        safeUnlinkSync(file.path);
      }
    }

    // Rebuild the master zip for this job after upload
    try {
      await rebuildJobMediaZip(companyId, jobId);
      console.log('📦 Master zip rebuilt for job', jobId);
    } catch (zipErr) {
      console.error('⚠️ Failed to rebuild job media zip:', zipErr);
    }

    console.log('📊 Upload complete:', { uploaded: uploadedFiles.length, errors: errors.length });

    res.status(201).json({
      success: true,
      message: `${uploadedFiles.length} file(s) uploaded successfully${errors.length > 0 ? `, ${errors.length} file(s) failed` : ''}`,
      data: {
        uploaded: uploadedFiles,
        errors: errors.length > 0 ? errors : undefined
      }
    });

  } catch (err) {
    console.error('❌ Upload job media error:', err);
    if (req.files) req.files.forEach(file => safeUnlinkSync(file.path));
    res.status(500).json({ success: false, message: `Internal server error: ${err.message}` });
  }
};

/**
 * Get all media for a job
 */
const getJobMedia = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { jobId } = req.params;
    const { step_type, media_type } = req.query;

    if (!jobId) {
      return res.status(400).json({ success: false, message: 'Job ID is required' });
    }

    const jobIdInt = parseInt(jobId, 10);

    let sql = `SELECT id, job_id, step_type, file_name, original_file_name, file_size,
      mime_type, media_type, description, uploaded_by_name, uploaded_by_staff_id, created_at
      FROM job_media WHERE job_id = $1 AND company_id = $2`;
    const params = [jobIdInt, companyId];
    let idx = 3;
    if (step_type) { sql += ` AND step_type = $${idx++}`; params.push(step_type); }
    if (media_type) { sql += ` AND media_type = $${idx++}`; params.push(media_type); }
    sql += ` ORDER BY created_at DESC`;

    const { data: media, error } = await query(sql, params);

    if (error) {
      console.error('Error fetching job media:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch media' });
    }

    const mediaWithUrls = (media || []).map(item => ({
      ...item,
      url: `/api/jobs/${jobId}/media/${item.id}`,
      thumbnail_url: item.media_type === 'image' ? `/api/jobs/${jobId}/media/${item.id}?thumbnail=true` : null
    }));

    res.json({ success: true, data: mediaWithUrls });

  } catch (err) {
    console.error('Get job media error:', err);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * Get/download a specific media file
 */
const getMediaFile = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { jobId, mediaId } = req.params;
    const { thumbnail } = req.query;

    const jobIdInt = parseInt(jobId, 10);

    const { data: media, error } = await queryOne(
      `SELECT * FROM job_media WHERE id = $1 AND job_id = $2 AND company_id = $3`,
      [mediaId, jobIdInt, companyId]
    );

    if (error || !media) {
      return res.status(404).json({ success: false, message: 'Media not found' });
    }

    if (!fs.existsSync(media.file_path)) {
      return res.status(404).json({ success: false, message: 'File not found on server' });
    }

    if (thumbnail === 'true' && media.media_type === 'image' && sharp) {
      try {
        const thumbnailBuffer = await sharp(media.file_path)
          .resize(200, 200, { fit: 'cover' })
          .jpeg({ quality: 70 })
          .toBuffer();

        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        return res.send(thumbnailBuffer);
      } catch (thumbnailError) {
        console.error('Thumbnail generation error:', thumbnailError);
      }
    }

    res.setHeader('Content-Type', media.mime_type);
    res.setHeader('Content-Length', media.file_size);
    res.setHeader('Content-Disposition', `inline; filename="${media.original_file_name}"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

    const fileStream = fs.createReadStream(media.file_path);
    fileStream.pipe(res);

  } catch (err) {
    console.error('Get media file error:', err);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * Delete a media file
 */
const deleteJobMedia = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { jobId, mediaId } = req.params;

    const jobIdInt = parseInt(jobId, 10);

    const { data: media, error: fetchError } = await queryOne(
      `SELECT * FROM job_media WHERE id = $1 AND job_id = $2 AND company_id = $3`,
      [mediaId, jobIdInt, companyId]
    );

    if (fetchError || !media) {
      return res.status(404).json({ success: false, message: 'Media not found' });
    }

    if (media.file_path && fs.existsSync(media.file_path)) {
      fs.unlinkSync(media.file_path);
    }

    const { error: deleteError } = await remove(
      'job_media',
      'id = $1 AND company_id = $2',
      [mediaId, companyId]
    );

    if (deleteError) {
      console.error('Error deleting media from database:', deleteError);
      return res.status(500).json({ success: false, message: 'Failed to delete media' });
    }

    // Rebuild the master zip after deletion
    try {
      await rebuildJobMediaZip(companyId, jobIdInt);
      console.log('📦 Master zip rebuilt after delete for job', jobIdInt);
    } catch (zipErr) {
      console.error('⚠️ Failed to rebuild job media zip:', zipErr);
    }

    res.json({ success: true, message: 'Media deleted successfully' });

  } catch (err) {
    console.error('Delete job media error:', err);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * Download all media for a job as a ZIP file.
 * Serves the pre-built master zip if it exists, otherwise builds on the fly.
 * GET /api/:tier/jobs/:jobId/media/download-zip
 */
const downloadJobMediaZip = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { jobId: jobIdParam } = req.params;
    const jobId = parseInt(jobIdParam, 10);

    if (!jobId || isNaN(jobId)) {
      return res.status(400).json({ success: false, message: 'Valid Job ID is required' });
    }

    const { data: job, error: jobError } = await queryOne(
      `SELECT id, job_code FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({ success: false, message: 'Job not found' });
    }

    const { data: mediaItems, error } = await query(
      `SELECT * FROM job_media WHERE company_id = $1 AND job_id = $2`,
      [companyId, jobId]
    );

    if (error) throw error;

    if (!mediaItems || mediaItems.length === 0) {
      return res.status(404).json({ success: false, message: 'No media found for this job' });
    }

    const jobLabel = (job.job_code || `job_${jobId}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    const zipFileName = `${jobLabel}_media.zip`;

    // Try serving pre-built zip
    const masterZipPath = path.join(UPLOADS_DIR, companyId, String(jobId), `${jobId}_media.zip`);
    if (fs.existsSync(masterZipPath)) {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${zipFileName}"`);
      const readStream = fs.createReadStream(masterZipPath);
      readStream.pipe(res);
      return;
    }

    // Fallback: build on the fly
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipFileName}"`);

    const archive = archiver('zip', { zlib: { level: 6 } });
    archive.on('error', (err) => {
      console.error('Download job media zip archive error:', err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: 'Failed to download media', error: err.message });
      } else {
        res.end();
      }
    });
    archive.pipe(res);

    for (const item of mediaItems) {
      if (item.file_path && fs.existsSync(item.file_path)) {
        const stepFolder = (item.step_type || 'general').replace(/[^a-zA-Z0-9_]/g, '_');
        archive.file(item.file_path, { name: `${stepFolder}/${item.original_file_name}` });
      }
    }

    await archive.finalize();

  } catch (err) {
    console.error('Download job media zip error:', err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'Failed to download media', error: err.message });
    }
  }
};

module.exports = {
  uploadJobMedia,
  getJobMedia,
  getMediaFile,
  deleteJobMedia,
  downloadJobMediaZip,
  rebuildJobMediaZip
};
