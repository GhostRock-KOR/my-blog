'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { updateStocks } = require('./update-stocks');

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

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

// 다른 사이트가 브라우저를 통해 이 API를 호출하지 못하게 한다.
// 사용자 정의 헤더가 있으면 교차 출처 요청은 사전 요청(preflight)에서 막히고, Origin도 직접 확인한다.
function isTrustedUpdateRequest(request) {
  if (request.headers['x-blog-update'] !== '1') return false;
  // DNS 리바인딩을 막기 위해 Host가 로컬 주소인지도 확인한다.
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host ?? '')) return false;
  const origin = request.headers.origin;
  return !origin || origin === `http://${request.headers.host}`;
}

// 업데이트는 백그라운드 작업으로 돌리고, 브라우저는 상태를 주기적으로 확인한다.
// 빌드가 겹치지 않도록 한 번에 한 작업만 실행한다.
function createUpdater(update) {
  let job = null;
  let nextId = 1;

  function start() {
    job = { id: String(nextId++), status: 'running', startedAt: Date.now() };
    const current = job;
    Promise.resolve()
      .then(() => update())
      .then((result) => {
        Object.assign(current, {
          status: 'done',
          result: {
            created: result.created,
            slug: result.slug,
            url: `/posts/${encodeURIComponent(result.slug)}/`,
            warnings: result.warnings ?? [],
          },
        });
      })
      .catch((error) => Object.assign(current, { status: 'error', error: error.message }));
    return current;
  }

  return {
    get job() { return job; },
    start,
  };
}

// GET은 버튼 표시 여부와 작업 상태 확인, POST는 작업 시작.
function handleUpdateApi(request, response, updater) {
  if (request.method === 'GET' || request.method === 'HEAD') {
    sendJson(response, 200, { available: true, job: updater.job });
    return;
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { Allow: 'GET, HEAD, POST' }).end();
    return;
  }
  if (!isTrustedUpdateRequest(request)) {
    sendJson(response, 403, { ok: false, error: '허용되지 않은 요청입니다.' });
    return;
  }

  if (updater.job?.status === 'running') {
    sendJson(response, 409, { ok: false, error: '업데이트가 이미 진행 중입니다.', job: updater.job });
    return;
  }

  sendJson(response, 202, { ok: true, job: updater.start() });
}

function handleRequest(request, response, root, updater) {
  if (request.url.split(/[?#]/)[0] === '/api/update') {
    handleUpdateApi(request, response, updater);
    return;
  }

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

function createServer(root = DIST, update = updateStocks) {
  const updater = createUpdater(update);
  return http.createServer((request, response) => handleRequest(request, response, root, updater));
}

if (require.main === module) {
  if (!fs.existsSync(DIST)) {
    console.error('dist/가 없습니다. 먼저 node scripts/build.js를 실행하세요.');
    process.exit(1);
  }
  createServer().listen(PORT, HOST, () => console.log(`미리보기: http://${HOST}:${PORT}/`));
}

module.exports = { createServer };
