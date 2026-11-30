'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createServer } = require('../scripts/serve');

async function start(t, update) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-test-'));
  fs.writeFileSync(path.join(root, 'index.html'), 'home');
  const server = createServer(root, update);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('업데이트 API는 상태 확인과 글 생성을 처리한다', async (t) => {
  let calls = 0;
  const base = await start(t, async () => {
    calls += 1;
    return { created: true, slug: '매일주식-2026-11-30', warnings: [] };
  });

  const status = await (await fetch(`${base}/api/update`)).json();
  assert.equal(status.available, true);

  const response = await fetch(`${base}/api/update`, { method: 'POST', headers: { 'X-Blog-Update': '1' } });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.url, `/posts/${encodeURIComponent('매일주식-2026-11-30')}/`);
  assert.equal(calls, 1);
});

test('업데이트 API는 다른 출처와 헤더 없는 요청을 거부한다', async (t) => {
  let calls = 0;
  const base = await start(t, async () => { calls += 1; return {}; });

  const noHeader = await fetch(`${base}/api/update`, { method: 'POST' });
  const otherOrigin = await fetch(`${base}/api/update`, {
    method: 'POST',
    headers: { 'X-Blog-Update': '1', Origin: 'https://evil.example' },
  });
  assert.equal(noHeader.status, 403);
  assert.equal(otherOrigin.status, 403);
  assert.equal(calls, 0);
});

test('업데이트가 실패하면 오류 메시지를 돌려준다', async (t) => {
  const base = await start(t, async () => { throw new Error('데이터 없음'); });
  const response = await fetch(`${base}/api/update`, { method: 'POST', headers: { 'X-Blog-Update': '1' } });
  assert.equal(response.status, 500);
  assert.equal((await response.json()).error, '데이터 없음');
});
