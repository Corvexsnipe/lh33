const path = require('path');
const mysql = require('mysql2/promise');
const QRCode = require('qrcode');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  if (!process.env.MYSQL_URL) throw new Error('MYSQL_URL is required');
  const publicAppUrl = process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000';
  const pool = mysql.createPool({ uri: process.env.MYSQL_URL, allowPublicKeyRetrieval: true });
  const [rows] = await pool.query('SELECT id,card_id,token FROM qr_cards ORDER BY id');
  for (const row of rows) {
    const png = await QRCode.toBuffer(`${publicAppUrl}/card/${row.token}`, {
      width: 600,
      margin: 2,
      color: { dark: '#5f1d2e', light: '#fff8f5' },
    });
    await pool.query('UPDATE qr_cards SET qr_image=? WHERE id=?', [png, row.id]);
  }
  await pool.end();
  console.log(`Rebuilt ${rows.length} QR image(s) for ${publicAppUrl}`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
