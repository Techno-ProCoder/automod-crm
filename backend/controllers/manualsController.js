const { query, queryOne, insert, update, updateOne, queryMaybeOne } = require("../utils/pg");
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'manuals');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  console.log('📁 Created manuals upload directory:', UPLOADS_DIR);
}

const getAllManuals = async (req, res) => {
  try {
    const { companyId } = req.user;

    if (!companyId) {
      return res.status(400).json({ success: false, message: 'Company ID is required' });
    }

    const { data: manuals, error } = await query(
      `SELECT id, title, description, file_name, file_size, uploaded_by, uploaded_by_name, created_at, updated_at
       FROM ops_manuals WHERE company_id = $1 ORDER BY created_at DESC`,
      [companyId]
    );

    if (error) {
      console.error('Error fetching manuals:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch manuals' });
    }

    return res.status(200).json({ success: true, data: manuals || [] });
  } catch (err) {
    console.error('Get manuals error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const uploadManual = async (req, res) => {
  try {
    const { companyId, id: userId, name: userName, tierLevel } = req.user;

    if (tierLevel !== 1 && tierLevel !== 11) {
      return res.status(403).json({ success: false, message: 'Only Tier 1 or Tier 1A users can upload manuals' });
    }
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'Company ID is required' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const { title, description } = req.body;

    if (!title || !title.trim()) {
      if (req.file.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, message: 'Title is required' });
    }

    const fileExtension = path.extname(req.file.originalname);
    const uniqueFileName = `${crypto.randomUUID()}${fileExtension}`;
    const companyDir = path.join(UPLOADS_DIR, companyId);
    if (!fs.existsSync(companyDir)) fs.mkdirSync(companyDir, { recursive: true });

    const finalPath = path.join(companyDir, uniqueFileName);
    fs.renameSync(req.file.path, finalPath);
    const relativePath = path.join('uploads', 'manuals', companyId, uniqueFileName).replace(/\\/g, '/');

    const { data: manual, error } = await insert('ops_manuals', {
      company_id: companyId,
      title: title.trim(),
      description: description?.trim() || null,
      file_name: uniqueFileName,
      original_file_name: req.file.originalname,
      file_size: req.file.size,
      file_path: relativePath,
      uploaded_by: userId,
      uploaded_by_name: userName
    });

    if (error) {
      console.error('Error saving manual to database:', error);
      if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
      return res.status(500).json({ success: false, message: 'Failed to save manual' });
    }

    return res.status(201).json({ success: true, message: 'Manual uploaded successfully', data: manual });
  } catch (err) {
    console.error('Upload manual error:', err);
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const downloadManual = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    if (!companyId) {
      return res.status(400).json({ success: false, message: 'Company ID is required' });
    }

    const { data: manual, error } = await queryOne(
      'SELECT * FROM ops_manuals WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error || !manual) {
      return res.status(404).json({ success: false, message: 'Manual not found' });
    }

    let filePath = path.join(UPLOADS_DIR, companyId, manual.file_name);
    if (!fs.existsSync(filePath) && manual.file_path && path.isAbsolute(manual.file_path)) {
      filePath = manual.file_path;
    }
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'File not found on server' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${manual.original_file_name || manual.title + '.pdf'}"`);
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error('Download manual error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const deleteManual = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { id } = req.params;

    if (tierLevel !== 1 && tierLevel !== 11) {
      return res.status(403).json({ success: false, message: 'Only Tier 1 or Tier 1A users can delete manuals' });
    }
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'Company ID is required' });
    }

    const { data: manual, error: fetchError } = await queryOne(
      'SELECT * FROM ops_manuals WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (fetchError || !manual) {
      return res.status(404).json({ success: false, message: 'Manual not found' });
    }

    const filePathToDelete = path.join(UPLOADS_DIR, companyId, manual.file_name);
    if (fs.existsSync(filePathToDelete)) fs.unlinkSync(filePathToDelete);

    const { error: deleteError } = await query(
      'DELETE FROM ops_manuals WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (deleteError) {
      console.error('Error deleting manual from database:', deleteError);
      return res.status(500).json({ success: false, message: 'Failed to delete manual' });
    }

    return res.status(200).json({ success: true, message: 'Manual deleted successfully' });
  } catch (err) {
    console.error('Delete manual error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

module.exports = { getAllManuals, uploadManual, downloadManual, deleteManual };
