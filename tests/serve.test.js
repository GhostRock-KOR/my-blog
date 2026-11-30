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

const post = (base, headers = { 'X-Blog-Update': '1' }) =>
  fetch(`${base}/api/update`, { method: 'POST', headers });

async function waitForJob(base, id) {
  for (let i = 0; i < 50; i += 1) {
    const { job } = await (await fetch(`${base}/api/update`)).json();
    if (job?.id === id && job.status !== 'running') return job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('작업이 끝나지 않았습니다.');
}

test('업데이트 API는 작업을 시작하고 결과를 알려준다', async (t) => {
  let calls = 0;
  const base = await start(t, async () => {
    calls += 1;
    return { created: true, slug: '매일주식-일반-2026-12-01', warnings: [] };
  });

  const status = await (await fetch(`${base}/api/update`)).json();
  assert.equal(status.available, true);

  const response = await post(base);
  assert.equal(response.status, 202);
  const job = await waitForJob(base, (await response.json()).job.id);
  assert.equal(job.status, 'done');
  assert.equal(job.result.url, `/posts/${encodeURIComponent('매일주식-일반-2026-12-01')}/`);
  assert.equal(calls, 1);
});

test('작업이 진행 중이면 새 작업을 거부한다', async (t) => {
  let release;
  const base = await start(t, () => new Promise((resolve) => { release = () => resolve({ created: true, slug: 'a' }); }));

  const first = await post(base);
  const second = await post(base);
  assert.equal(second.status, 409);
  assert.equal((await second.json()).job.status, 'running');
  release();
  await waitForJob(base, (await first.json()).job.id);
});

test('업데이트 API는 다른 출처와 헤더 없는 요청을 거부한다', async (t) => {
  let calls = 0;
  const base = await start(t, async () => { calls += 1; return {}; });

  assert.equal((await post(base, {})).status, 403);
  assert.equal((await post(base, { 'X-Blog-Update': '1', Origin: 'https://evil.example' })).status, 403);
  assert.equal(calls, 0);
});

test('업데이트가 실패하면 작업 상태에 오류 메시지를 남긴다', async (t) => {
  const base = await start(t, async () => { throw new Error('데이터 없음'); });
  const job = await waitForJob(base, (await (await post(base)).json()).job.id);
  assert.equal(job.status, 'error');
  assert.equal(job.error, '데이터 없음');
});
