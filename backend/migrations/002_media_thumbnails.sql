ALTER TABLE media_files
  ADD COLUMN thumbnail_path VARCHAR(500) NULL AFTER file_path;

CREATE INDEX idx_media_category_created ON media_files (category, created_at);
