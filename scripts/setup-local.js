const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const root = path.join(__dirname, '..');
const backendEnv = path.join(root, 'backend', '.env');
const frontendEnv = path.join(root, 'frontend', '.env');

function copyIfMissing(source, target) {
  if (!fs.existsSync(target)) fs.copyFileSync(source, target);
}

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); }));
}

async function main() {
  copyIfMissing(path.join(root, 'backend', '.env.example'), backendEnv);
  copyIfMissing(path.join(root, 'frontend', '.env.example'), frontendEnv);

  let env = fs.readFileSync(backendEnv, 'utf8');
  if (env.includes('change-me-to-a-long-random-secret')) {
    env = env.replace('change-me-to-a-long-random-secret', crypto.randomBytes(32).toString('hex'));
  }

  if (env.includes('mysql://user:password@host:3306/default')) {
    const mysqlUrl = process.env.MYSQL_URL || await ask('Paste your MySQL connection URL: ');
    if (mysqlUrl) env = env.replace('mysql://user:password@host:3306/default', mysqlUrl);
  }

  fs.writeFileSync(backendEnv, env, { mode: 0o600 });
  console.log('Local environment files are ready.');
  console.log('Next steps: npm run db:init, then npm run dev');
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
