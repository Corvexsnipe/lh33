const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

async function main() {
  if (!process.env.MYSQL_URL) throw new Error('MYSQL_URL is required');
  const migrationsDir = path.join(__dirname, '..', 'migrations');
  const files = fs.readdirSync(migrationsDir).filter((file) => file.endsWith('.sql')).sort();
  const conn = await mysql.createConnection({ uri: process.env.MYSQL_URL, multipleStatements: true, allowPublicKeyRetrieval: true });
  try {
    // Containers can start concurrently. Serialize DDL and migration tracking.
    const [[lock]] = await conn.query("SELECT GET_LOCK(CONCAT('luma:', LEFT(DATABASE(), 50)), 60) AS acquired");
    if (Number(lock.acquired) !== 1) throw new Error('Could not acquire database migration lock');
    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [[tableCountRow]] = await conn.query("SELECT COUNT(*) count FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME<>'schema_migrations'");
    const [appliedRows] = await conn.query('SELECT id FROM schema_migrations');
    const applied = new Set(appliedRows.map((row) => row.id));

    // Existing installations created before migration tracking are baselined instead of reapplied.
    if (tableCountRow.count > 0 && !applied.has('001_initial_schema.sql')) {
      await conn.query('INSERT IGNORE INTO schema_migrations (id) VALUES (?)', ['001_initial_schema.sql']);
      applied.add('001_initial_schema.sql');
    }

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await conn.query(sql);
      await conn.query('INSERT INTO schema_migrations (id) VALUES (?)', [file]);
      console.log(`Applied migration ${file}`);
    }
    const [rows] = await conn.query('SELECT COUNT(*) count FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
    console.log(`Database schema ready (${rows[0].count} tables)`);
  } finally {
    // Closing this connection also releases its migration lock.
    await conn.end();
  }
}

main().catch((error) => { console.error(error.message); process.exit(1); });
