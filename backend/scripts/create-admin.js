const crypto = require('crypto');
const readline = require('readline');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

function ask(question, hidden = false) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  if (hidden && process.stdout.isTTY) {
    process.stdout.write(question);
    return new Promise((resolve) => {
      const stdin = process.openStdin();
      let value = '';
      process.stdin.on('data', (chunk) => {
        chunk = chunk + '';
        for (const char of chunk) {
          if (char === '\n' || char === '\r') { process.stdout.write('\n'); rl.close(); resolve(value); return; }
          value += char;
        }
      });
    });
  }
  return new Promise((resolve) => rl.question(question, (answer) => { rl.close(); resolve(answer); }));
}

async function main() {
  if (!process.env.MYSQL_URL) throw new Error('MYSQL_URL is required');
  const username = process.env.ADMIN_USERNAME || await ask('Admin username [LumaAdmin]: ') || 'LumaAdmin';
  const password = process.env.ADMIN_PASSWORD || await ask('Admin password: ', true);
  if (password.length < 12) throw new Error('Admin password must be at least 12 characters');
  const email = process.env.ADMIN_EMAIL || null;
  const conn = await mysql.createConnection({ uri: process.env.MYSQL_URL, allowPublicKeyRetrieval: true });
  try {
    const hash = await bcrypt.hash(password, 12);
    const id = crypto.randomUUID();
    await conn.query(
      `INSERT INTO admin_users (id,username,email,password_hash,role_id) VALUES (?,?,?,?,1)
       ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash), email=VALUES(email), status='ACTIVE'`,
      [id, username, email, hash]
    );
    console.log(`Admin account ${username} created or password updated`);
  } finally {
    await conn.end();
  }
}

main().catch((error) => { console.error(error.message); process.exit(1); });
