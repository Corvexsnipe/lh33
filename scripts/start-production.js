const { spawn } = require('node:child_process');
const path = require('node:path');

// Layout produced by the root Dockerfile.
const root = path.resolve(__dirname, '..');
const children = new Set();
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
  const deadline = setTimeout(() => {
    for (const child of children) child.kill('SIGKILL');
    process.exit(code);
  }, 10000);
  deadline.unref();
}

function launch(name, cwd, entry, env, service = false) {
  const child = spawn(process.execPath, [entry], {
    cwd, env: { ...process.env, ...env }, stdio: 'inherit',
  });
  children.add(child);
  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0 && !signal) resolve();
      else reject(new Error(`${name} exited (${signal || code})`));
    });
    child.once('close', () => children.delete(child));
  });
  // Supervise both servers: a dead API must not leave a healthy-looking site.
  if (service) {
    done.then(() => {
      if (!stopping) { console.error(`${name} stopped unexpectedly`); stop(1); }
    }, (error) => {
      if (!stopping) { console.error(error.message); stop(1); }
    });
  }
  return done;
}

async function main() {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 4000) {
    throw new Error('PORT must be a valid public port other than the internal API port 4000');
  }
  if (!process.env.MYSQL_URL) throw new Error('MYSQL_URL is required at runtime');
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required at runtime');
  const apiDir = path.join(root, 'api');
  if (process.env.SKIP_DB_MIGRATIONS !== 'true') {
    await launch('Database migrations', apiDir, 'scripts/init-db.js', {});
  }
  if (stopping) return;
  launch('API', apiDir, 'dist/index.js', { PORT: '4000', HOST: '127.0.0.1' }, true);
  for (let attempt = 0; attempt < 30 && !stopping; attempt++) {
    try {
      const response = await fetch('http://127.0.0.1:4000/api/health', {
        signal: AbortSignal.timeout(2000),
      });
      await response.arrayBuffer();
      if (response.ok) {
        if (stopping) return;
        launch('Frontend', path.join(root, 'web'), 'frontend/server.js', {
          PORT: String(port), HOSTNAME: '0.0.0.0',
        }, true);
        return;
      }
    } catch { /* The API may still be connecting to MySQL. */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!stopping) throw new Error('API did not become healthy; check MYSQL_URL and the database schema');
}

process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
main().catch((error) => { console.error(error.message); stop(1); });
