'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseFrontmatter } = require('./lib/frontmatter');
const { markdownToHtml } = require('./lib/markdown');
const { renderIndex, renderNotFound, renderPost } = require('./lib/render');

const ROOT = path.resolve(__dirname, '..');

function assertValidSlug(slug) {
  if (!slug || slug.includes('..') || /[/\\\u0000-\u001f\u007f]/.test(slug)) {
    throw new Error(`사용할 수 없는 파일명입니다: "${slug}"`);
  }
}

function readPosts(contentDir, slugs) {
  const posts = [];
  const errors = [];

  for (const { slug, file } of slugs) {
    try {
      assertValidSlug(slug);
      const { data, body } = parseFrontmatter(fs.readFileSync(path.join(contentDir, file), 'utf8'));
      if (!data.draft) posts.push({ ...data, slug, html: markdownToHtml(body) });
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
    }
  }

  if (errors.length) throw new Error(`글을 처리하지 못했습니다.\n${errors.map((e) => `  - ${e}`).join('\n')}`);

  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

function listPostFiles(contentDir) {
  if (!fs.existsSync(contentDir)) return [];
  return fs.readdirSync(contentDir)
    .filter((file) => file.endsWith('.md') && !file.startsWith('.'))
    .map((file) => ({ file, slug: file.slice(0, -3) }));
}

function readTemplates(templateDir) {
  const read = (name) => fs.readFileSync(path.join(templateDir, name), 'utf8');
  return { base: read('base.html'), index: read('index.html'), post: read('post.html'), notFound: read('404.html') };
}

function writePage(outDir, relativePath, html) {
  const target = path.join(outDir, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html);
}

function replaceDirectory(tempDir, outDir) {
  const backup = `${tempDir}-old`;
  const hadOutput = fs.existsSync(outDir);
  if (hadOutput) fs.renameSync(outDir, backup);
  try {
    fs.renameSync(tempDir, outDir);
  } catch (error) {
    if (hadOutput) fs.renameSync(backup, outDir);
    throw error;
  }
  if (hadOutput) fs.rmSync(backup, { recursive: true, force: true });
}

function build(options = {}) {
  const contentDir = options.contentDir ?? path.join(ROOT, 'content', 'posts');
  const outDir = options.outDir ?? path.join(ROOT, 'dist');
  const staticDir = path.join(ROOT, 'static');
  const site = options.site ?? require(path.join(ROOT, 'site.config.js'));

  const posts = readPosts(contentDir, listPostFiles(contentDir));
  const templates = readTemplates(path.join(ROOT, 'templates'));

  fs.mkdirSync(path.dirname(outDir), { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(path.dirname(outDir), '.dist-'));

  try {
    fs.chmodSync(tempDir, 0o755);
    fs.cpSync(staticDir, tempDir, { recursive: true });

    writePage(tempDir, 'index.html', renderIndex(posts, site, templates));
    posts.forEach((post, index) => {
      const older = posts[index + 1];
      const newer = posts[index - 1];
      writePage(tempDir, path.join('posts', post.slug, 'index.html'), renderPost(post, older, newer, site, templates));
    });

    const assets = {
      css: fs.readFileSync(path.join(staticDir, 'css', 'style.css'), 'utf8'),
      js: ['theme.js', 'update.js'].map((name) => fs.readFileSync(path.join(staticDir, 'js', name), 'utf8')).join('\n'),
    };
    writePage(tempDir, '404.html', renderNotFound(site, templates, assets));

    replaceDirectory(tempDir, outDir);
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }

  return { posts: posts.length, outDir };
}

if (require.main === module) {
  try {
    const result = build();
    console.log(`빌드 완료: 글 ${result.posts}개 → ${path.relative(process.cwd(), result.outDir) || '.'}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { build };
