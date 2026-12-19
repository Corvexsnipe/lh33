const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const backendEnv = path.join(root, 'backend', '.env');
const frontendEnv = path.join(root, 'frontend', '.env');

function fail(message) {
  console.error(`\nLUMA HEARTS local setup is incomplete.\n${message}\n`);
  console.error('Run: npm run setup');
  console.error('Then: npm run db:init');
  console.error('Then: npm run dev\n');
  process.exit(1);
}

if (!fs.existsSync(backendEnv) || !fs.existsSync(frontendEnv)) fail('Missing backend/.env or frontend/.env.');
const env = fs.readFileSync(backendEnv, 'utf8');
if (!env.includes('MYSQL_URL=') || env.includes('mysql://user:password@host:3306/default')) fail('backend/.env still has the placeholder MYSQL_URL.');
if (!env.includes('JWT_SECRET=') || env.includes('change-me-to-a-long-random-secret')) fail('backend/.env still has the placeholder JWT_SECRET.');
