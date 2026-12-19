const net = require('net');

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.end(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1200, () => { socket.destroy(); resolve(false); });
  });
}

async function main() {
  const [frontendOpen, backendOpen] = await Promise.all([portOpen(3000), portOpen(4000)]);
  if (frontendOpen && backendOpen) {
    console.log('LUMA HEARTS is already running.');
    console.log('Frontend: http://localhost:3000');
    console.log('Backend:  http://localhost:4000/api');
    return;
  }
  if (frontendOpen || backendOpen) {
    console.error(`Port ${frontendOpen ? 3000 : 4000} is already in use. Stop the existing server first, then run npm run dev again.`);
    process.exit(1);
  }

  const { concurrently } = require('concurrently');
  const { result } = concurrently([
    { command: 'npm run dev -w backend', name: 'backend' },
    { command: 'npm run dev -w frontend', name: 'frontend' },
  ], { killOthersOn: ['failure'] });
  result.catch(() => process.exit(1));
}

main();
