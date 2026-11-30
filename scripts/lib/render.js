'use strict';

const { escapeHtml } = require('./markdown');

// 한 번만 치환하므로 글 본문에 있는 {{key}}는 다시 해석되지 않는다.
function renderTemplate(template, values) {
  return template.replace(/\{\{\{(\w+)\}\}\}|\{\{(\w+)\}\}/g, (_, rawKey, escapedKey) => {
    const key = rawKey ?? escapedKey;
    if (!Object.hasOwn(values, key)) throw new Error(`템플릿 값이 없습니다: ${key}`);
    return rawKey ? String(values[key]) : escapeHtml(values[key]);
  });
}

function formatDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

function renderTags(tags) {
  if (!tags.length) return '';
  const items = tags.map((tag) => `<li>#${escapeHtml(tag)}</li>`).join('');
  return `<ul class="tags" aria-label="태그">${items}</ul>`;
}

function renderTime(date) {
  return `<time datetime="${escapeHtml(date)}">${escapeHtml(formatDate(date))}</time>`;
}

function postHref(slug, prefix) {
  return escapeHtml(`${prefix}${encodeURIComponent(slug)}/`);
}

function renderPage({ site, templates, title, description, homeHref, styles, scripts, content }) {
  return renderTemplate(templates.base, {
    lang: site.lang,
    pageTitle: title,
    description,
    homeHref,
    siteTitle: site.title,
    year: new Date().getFullYear(),
    styles,
    scripts,
    content,
  });
}

function linkedAssets(root) {
  return {
    styles: `<link rel="stylesheet" href="${root}css/style.css">`,
    scripts: `<script src="${root}js/theme.js" defer></script>\n  <script src="${root}js/update.js" defer></script>`,
  };
}

function renderIndex(posts, site, templates) {
  const items = posts.map((post) => `<li class="post-card">
  <h2><a href="${postHref(post.slug, 'posts/')}">${escapeHtml(post.title)}</a></h2>
  <p class="post-date">${renderTime(post.date)}</p>
  ${post.description ? `<p class="post-summary">${escapeHtml(post.description)}</p>` : ''}
  ${renderTags(post.tags)}
</li>`).join('\n');

  const postList = posts.length
    ? `<ul class="post-list">\n${items}\n</ul>`
    : '<p class="empty">아직 작성된 글이 없습니다.</p>';

  const content = renderTemplate(templates.index, {
    siteTitle: site.title,
    siteDescription: site.description,
    postList,
  });

  return renderPage({
    site,
    templates,
    title: site.title,
    description: site.description,
    homeHref: './',
    ...linkedAssets('./'),
    content,
  });
}

function renderNavLink(post, label, className) {
  if (!post) return '<span></span>';
  return `<a class="${className}" href="${postHref(post.slug, '../')}"><span>${label}</span><strong>${escapeHtml(post.title)}</strong></a>`;
}

function renderPost(post, older, newer, site, templates) {
  const content = renderTemplate(templates.post, {
    title: post.title,
    time: renderTime(post.date),
    tags: renderTags(post.tags),
    body: post.html,
    previous: renderNavLink(older, '이전 글', 'nav-previous'),
    next: renderNavLink(newer, '다음 글', 'nav-next'),
    homeHref: '../../',
  });

  return renderPage({
    site,
    templates,
    title: `${post.title} | ${site.title}`,
    description: post.description || site.description,
    homeHref: '../../',
    ...linkedAssets('../../'),
    content,
  });
}

// 404 페이지는 어떤 깊이의 URL에서도 열리므로 CSS와 JS를 문서에 직접 포함한다.
function renderNotFound(site, templates, assets) {
  const homeHref = site.basePath;
  return renderPage({
    site,
    templates,
    title: `페이지를 찾을 수 없습니다 | ${site.title}`,
    description: site.description,
    homeHref,
    styles: `<style>${assets.css}</style>`,
    scripts: `<script>${assets.js}</script>`,
    content: renderTemplate(templates.notFound, { homeHref }),
  });
}

module.exports = { formatDate, renderIndex, renderNotFound, renderPost, renderTemplate };
