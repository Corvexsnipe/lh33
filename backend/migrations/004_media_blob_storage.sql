-- Store all uploaded media and generated QR images inside the database
-- (no filesystem dependency — required for stateless/ephemeral hosting).
-- file_path / thumbnail_path / qr_image_path are kept for legacy rows;
-- new rows always populate the blob columns.

ALTER TABLE media_files
  ADD COLUMN file_data LONGBLOB NULL AFTER thumbnail_path,
  ADD COLUMN thumbnail_data LONGBLOB NULL AFTER file_data;

ALTER TABLE qr_cards
  ADD COLUMN qr_image LONGBLOB NULL AFTER qr_image_path;
