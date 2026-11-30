'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const DIST = path.resolve(__dirname, '..', 'dist');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 4000;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function sendFile(request, response, file, status = 200) {
  const type = MIME_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  if (request.method === 'HEAD') response.end();
  else fs.createReadStream(file).pipe(response);
}

function sendNotFound(request, response, root) {
  const page = path.join(root, '404.html');
  if (fs.existsSync(page)) sendFile(request, response, page, 404);
  else response.writeHead(404).end('Not Found');
}

function handleRequest(request, response, root) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const rawPath = request.url.split(/[?#]/)[0];
  let pathname;
  try {
    pathname = decodeURIComponent(rawPath);
  } catch {
    response.writeHead(400).end('Bad Request');
    return;
  }
  if (pathname.includes('\0') || pathname.includes('\\')) {
    response.writeHead(400).end('Bad Request');
    return;
  }

  const target = path.resolve(root, `.${path.posix.normalize(`/${pathname}`)}`);
  if (target !== root && !target.startsWith(root + path.sep)) {
    sendNotFound(request, response, root);
    return;
  }

  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    sendNotFound(request, response, root);
    return;
  }

  if (stat.isDirectory()) {
    // 상대 경로 링크가 올바르게 풀리도록 디렉터리 URL은 항상 /로 끝나게 한다.
    if (!rawPath.endsWith('/')) {
      response.writeHead(301, { Location: `/${rawPath.replace(/^\/+/, '')}/` }).end();
      return;
    }
    const index = path.join(target, 'index.html');
    if (fs.existsSync(index)) sendFile(request, response, index);
    else sendNotFound(request, response, root);
    return;
  }

  sendFile(request, response, target);
}

function createServer(root = DIST) {
  return http.createServer((request, response) => handleRequest(request, response, root));
}

if (require.main === module) {
  if (!fs.existsSync(DIST)) {
    console.error('dist/가 없습니다. 먼저 node scripts/build.js를 실행하세요.');
    process.exit(1);
  }
  createServer().listen(PORT, HOST, () => console.log(`미리보기: http://${HOST}:${PORT}/`));
}

module.exports = { createServer };
