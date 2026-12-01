-- Optional SKU product image (stored locally; filename only in DB)
ALTER TABLE skus ADD COLUMN IF NOT EXISTS image_file_name TEXT;
