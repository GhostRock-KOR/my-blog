'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { build } = require('./build');
const { STOCKS, buildStockPost, dateInZone, parseChart, parseNewsRss, stockPostSlug } = require('./lib/stocks');

const ROOT = path.resolve(__dirname, '..');
const TIMEOUT_MS = 15000;
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; static-blog-builder)' };

async function fetchText(url) {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function fetchQuote(stock, nowMs) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(stock.symbol)}?range=10d&interval=1d`;
  return parseChart(JSON.parse(await fetchText(url)), nowMs);
}

async function fetchNews(stock) {
  const query = encodeURIComponent(`${stock.query} when:3d`);
  return parseNewsRss(await fetchText(`https://news.google.com/rss/search?q=${query}&hl=ko&gl=KR&ceid=KR:ko`));
}

async function collect(stock, nowMs) {
  const [quote, news] = await Promise.allSettled([fetchQuote(stock, nowMs), fetchNews(stock)]);
  return {
    stock,
    quote: quote.status === 'fulfilled' ? quote.value : null,
    news: news.status === 'fulfilled' ? news.value : [],
    errors: [
      quote.status === 'rejected' && `${stock.name} 시세: ${quote.reason.message}`,
      news.status === 'rejected' && `${stock.name} 뉴스: ${news.reason.message}`,
    ].filter(Boolean),
  };
}

async function generateGeneral(postDate, now) {
  const entries = await Promise.all(STOCKS.map((stock) => collect(stock, now.getTime())));
  const warnings = entries.flatMap((entry) => entry.errors);
  if (entries.every((entry) => !entry.quote && !entry.news.length)) {
    throw new Error(`데이터를 하나도 가져오지 못했습니다.\n${warnings.map((e) => `  - ${e}`).join('\n')}`);
  }
  return { source: buildStockPost(entries, postDate), warnings };
}

// 오늘(한국 시간) 날짜의 매일주식(일반) 글을 만들고 사이트를 다시 빌드한다.
// 하루에 글 하나이며, 같은 날 다시 실행하면 그날 글을 덮어쓴다.
async function updateStocks(options = {}) {
  const now = options.now ?? new Date();
  const contentDir = options.contentDir ?? path.join(ROOT, 'content', 'posts');
  const postDate = dateInZone(now, 'Asia/Seoul');
  const slug = stockPostSlug(postDate);
  const { source, warnings } = await generateGeneral(postDate, now);

  const file = path.join(contentDir, `${slug}.md`);
  const existed = fs.existsSync(file);
  fs.mkdirSync(contentDir, { recursive: true });
  fs.writeFileSync(file, source);

  const result = build(options.buildOptions);
  return { slug, file, created: !existed, warnings, posts: result.posts };
}

if (require.main === module) {
  updateStocks()
    .then((result) => {
      console.log(`${result.created ? '새 글 작성' : '오늘 글 갱신'}: content/posts/${result.slug}.md (전체 글 ${result.posts}개)`);
      result.warnings.forEach((warning) => console.warn(`경고: ${warning}`));
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}

module.exports = { updateStocks };
