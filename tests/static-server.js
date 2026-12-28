'use strict';

/** Мини-сервер для проверки статической сборки GitHub Pages в тестах. */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = path.join(__dirname, '..', '_site');
const port = Number(process.env.STATIC_TEST_PORT) || 4174;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer((request, response) => {
  try {
    const url = new URL(request.url || '/', 'http://127.0.0.1');
    let pathname = decodeURIComponent(url.pathname);
    // GitHub Pages для проектного сайта отдаёт файлы из подпапки /sadaka-app/.
    if (pathname === '/sadaka-app') {
      response.writeHead(302, { Location: '/sadaka-app/' });
      response.end();
      return;
    }
    if (pathname.startsWith('/sadaka-app/')) pathname = pathname.slice('/sadaka-app'.length);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const filePath = path.normalize(path.join(root, pathname));
    if (!filePath.startsWith(root + path.sep)) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not found');
        return;
      }
      response.writeHead(200, {
        'Content-Type': CONTENT_TYPES[path.extname(filePath)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      response.end(data);
    });
  } catch {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Server error');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[sadaka-static] http://127.0.0.1:${port}`);
});

const stop = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
