// Run once from the machine holding the original files, before moving hosts.
// Copies bytes without regenerating QR URLs, changing tokens, or deleting files.
const fs = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

async function readFile(storedPath, qrCardId) {
  const candidates = [];
  if (storedPath) candidates.push(storedPath);
  if (qrCardId && /^CC-\d+$/.test(qrCardId)) {
    candidates.push(path.join(__dirname, '..', 'uploads', 'qr', `${qrCardId}.png`));
  }
  for (const candidate of candidates) {
    try { return await fs.readFile(candidate); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return null;
}

async function main() {
  if (!process.env.MYSQL_URL) throw new Error('MYSQL_URL is required');
  const db = await mysql.createConnection({ uri: process.env.MYSQL_URL, allowPublicKeyRetrieval: true });
  let imported = 0, missing = 0;
  try {
    const [cards] = await db.query('SELECT id,card_id,qr_image_path FROM qr_cards WHERE qr_image IS NULL');
    for (const card of cards) {
      const bytes = await readFile(card.qr_image_path, card.card_id);
      if (!bytes) { missing++; console.error(`Missing QR image: ${card.card_id}`); continue; }
      const [result] = await db.query('UPDATE qr_cards SET qr_image=? WHERE id=? AND qr_image IS NULL', [bytes, card.id]);
      imported += result.affectedRows;
    }
    const [media] = await db.query('SELECT id,file_path,thumbnail_path,file_data IS NULL AS needs_file,thumbnail_data IS NULL AS needs_thumbnail FROM media_files WHERE file_data IS NULL OR (thumbnail_path IS NOT NULL AND thumbnail_data IS NULL)');
    for (const row of media) {
      for (const [column, storedPath, needed] of [
        ['file_data', row.file_path, row.needs_file],
        ['thumbnail_data', row.thumbnail_path, row.needs_thumbnail && row.thumbnail_path],
      ]) {
        if (!needed) continue;
        const bytes = await readFile(storedPath);
        if (!bytes) { missing++; console.error(`Missing ${column} for media ${row.id}`); continue; }
        const [result] = await db.query(`UPDATE media_files SET ${column}=? WHERE id=? AND ${column} IS NULL`, [bytes, row.id]);
        imported += result.affectedRows;
      }
    }
    console.log(`Imported ${imported} image blobs; ${missing} missing source files. Original files retained.`);
    if (missing) process.exitCode = 1;
  } finally { await db.end(); }
}

main().catch((error) => { console.error(error.code || error.message); process.exitCode = 1; });
