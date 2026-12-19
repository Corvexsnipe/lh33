const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

function fixture(t, extraEnv = {}) {
  const root = fs.mkdtempSync(path.join(__dirname, '.startup-test-'));
  for (const dir of ['scripts', 'api/dist', 'api/scripts', 'web/frontend']) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }
  fs.copyFileSync(path.join(__dirname, 'start-production.js'), path.join(root, 'scripts/start-production.js'));
  fs.writeFileSync(path.join(root, 'api/scripts/init-db.js'), 'process.exit(0)');
  fs.writeFileSync(path.join(root, 'api/dist/index.js'), `
    require('node:http').createServer((req,res)=>{
      if(req.url==='/crash') return process.exit(7);
      res.end(JSON.stringify({port:process.env.PORT,host:process.env.HOST,pid:process.pid}));
    }).listen(Number(process.env.PORT),process.env.HOST);
  `);
  fs.writeFileSync(path.join(root, 'web/frontend/server.js'), `
    require('node:http').createServer(async(req,res)=>{
      const data=await (await fetch('http://127.0.0.1:4000/api/health')).json();
      res.end(JSON.stringify({frontendPort:process.env.PORT,pid:process.pid,api:data}));
    }).listen(Number(process.env.PORT),process.env.HOSTNAME);
  `);
  const child = spawn(process.execPath, [path.join(root, 'scripts/start-production.js')], {
    env: { ...process.env, PORT: '3109', MYSQL_URL: 'mysql://fixture', JWT_SECRET: 'test-only',
      SKIP_DB_MIGRATIONS: 'false', ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  const exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await exited;
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { child, exited, output: () => output };
}

async function waitForSite() {
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch('http://127.0.0.1:3109', { signal: AbortSignal.timeout(250) });
      return await response.json();
    } catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
  }
  throw new Error('Production supervisor did not start the site');
}

test('public PORT stays separate from API and an API crash stops the whole app', { timeout: 15000 }, async (t) => {
  const { exited } = fixture(t);
  const response = await waitForSite();
  assert.equal(response.frontendPort, '3109');
  assert.equal(response.api.port, '4000');
  assert.equal(response.api.host, '127.0.0.1');
  await fetch('http://127.0.0.1:4000/crash').catch(() => {});
  assert.equal(await exited, 1);
  await assert.rejects(fetch('http://127.0.0.1:3109'));
});

test('missing runtime database configuration exits with a clear error', { timeout: 5000 }, async (t) => {
  const { exited, output } = fixture(t, { MYSQL_URL: '' });
  assert.equal(await exited, 1);
  assert.match(output(), /MYSQL_URL is required at runtime/);
});

test('the public port cannot collide with internal API port 4000', { timeout: 5000 }, async (t) => {
  const { exited, output } = fixture(t, { PORT: '4000' });
  assert.equal(await exited, 1);
  assert.match(output(), /other than the internal API port 4000/);
});
