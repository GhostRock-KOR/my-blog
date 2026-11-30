'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { build } = require('../scripts/build');

const site = { title: '테스트', description: '설명', lang: 'ko', basePath: '/' };

function setup(t, posts) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const contentDir = path.join(root, 'posts');
  const outDir = path.join(root, 'dist');
  fs.mkdirSync(contentDir);
  for (const [name, source] of Object.entries(posts)) fs.writeFileSync(path.join(contentDir, name), source);
  return { root, contentDir, outDir };
}

const post = (title, date, extra = '') => `---\ntitle: ${title}\ndate: ${date}\n${extra}---\n\n본문 ${title}`;

test('글을 날짜 내림차순으로 만들고 초안을 제외한다', (t) => {
  const { contentDir, outDir } = setup(t, {
    'old.md': post('오래된 글', '2026-01-01'),
    'new.md': post('새 글', '2026-03-01'),
    'draft.md': post('초안', '2026-04-01', 'draft: true\n'),
  });
  const result = build({ contentDir, outDir, site });
  assert.equal(result.posts, 2);

  const index = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  assert.ok(index.indexOf('새 글') < index.indexOf('오래된 글'));
  assert.ok(!index.includes('초안'));
  assert.ok(!fs.existsSync(path.join(outDir, 'posts', 'draft')));

  const newer = fs.readFileSync(path.join(outDir, 'posts', 'new', 'index.html'), 'utf8');
  assert.match(newer, /href="\.\.\/\.\.\/css\/style\.css"/);
  assert.match(newer, /nav-previous" href="\.\.\/old\/"/);
  assert.ok(fs.existsSync(path.join(outDir, '404.html')));
  assert.ok(fs.existsSync(path.join(outDir, 'js', 'theme.js')));
});

test('한글 파일명은 인코딩된 링크로 만든다', (t) => {
  const { contentDir, outDir } = setup(t, { '첫 글.md': post('첫 글', '2026-01-01') });
  build({ contentDir, outDir, site });
  assert.ok(fs.existsSync(path.join(outDir, 'posts', '첫 글', 'index.html')));
  const index = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  assert.ok(index.includes(`posts/${encodeURIComponent('첫 글')}/`));
});

test('제목과 설명을 이스케이프한다', (t) => {
  const { contentDir, outDir } = setup(t, { 'x.md': post('<img src=x onerror=alert(1)>', '2026-01-01') });
  build({ contentDir, outDir, site });
  const html = fs.readFileSync(path.join(outDir, 'posts', 'x', 'index.html'), 'utf8');
  assert.ok(!html.includes('<img src=x'));
});

test('오류가 있으면 파일명을 알리고 기존 결과물을 보존한다', (t) => {
  const { contentDir, outDir } = setup(t, { 'good.md': post('좋은 글', '2026-01-01') });
  build({ contentDir, outDir, site });
  fs.writeFileSync(path.join(contentDir, 'bad.md'), '---\ntitle: 날짜 없음\n---\n');

  assert.throws(() => build({ contentDir, outDir, site }), /bad\.md: 필수 항목 date/);
  assert.ok(fs.existsSync(path.join(outDir, 'posts', 'good', 'index.html')));
  assert.deepEqual(fs.readdirSync(path.dirname(outDir)).filter((name) => name.startsWith('.dist-')), []);
});

test('..이 포함된 파일명은 거부한다', (t) => {
  const { contentDir, outDir } = setup(t, { 'a..b.md': post('글', '2026-01-01') });
  assert.throws(() => build({ contentDir, outDir, site }), /사용할 수 없는 파일명/);
});
