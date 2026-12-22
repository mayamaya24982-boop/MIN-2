/**
 * Serves a Next.js app (run from the app's folder): node ../../scripts/next-server.mjs <port> [--dev]
 *
 * Why not `next start`: Next forwards /api to the backend without the client's address, and passes on
 * whatever X-Forwarded-For the browser sent. The backend trusts that header from this machine (rate
 * limits, audit log), so it is rewritten here from the real socket address.
 * Set TRUST_PROXY=true only when a reverse proxy you control sits in front and sets X-Forwarded-For.
 */
import { createServer } from 'node:http';
import next from 'next';

const port = Number(process.env.PORT || process.argv[2] || 3000);
const hostname = process.env.HOST || '0.0.0.0';
const dev = process.argv.includes('--dev');
const trustProxy = process.env.TRUST_PROXY === 'true';

const app = next({ dev, dir: process.cwd(), hostname, port });
const handle = app.getRequestHandler();
await app.prepare();

const stampClientAddress = (request) => {
  const client = (request.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  const forwarded = trustProxy ? request.headers['x-forwarded-for'] : undefined;
  request.headers['x-forwarded-for'] = forwarded ? `${forwarded}, ${client}` : client;
  delete request.headers['x-real-ip'];
  delete request.headers.forwarded;
};

const server = createServer((request, response) => {
  stampClientAddress(request);
  void handle(request, response);
});
const upgrade = app.getUpgradeHandler();
server.on('upgrade', (request, socket, head) => {
  stampClientAddress(request);
  void upgrade(request, socket, head);
});
server.listen(port, hostname, () => console.log(`Ready on http://${hostname}:${port}${dev ? ' (development)' : ''}`));
