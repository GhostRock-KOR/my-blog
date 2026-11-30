'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseFrontmatter } = require('../scripts/lib/frontmatter');
const { markdownToHtml } = require('../scripts/lib/markdown');
const { STOCKS, buildStockPost, formatPrice, parseChart, parseNewsRss, stockPostSlug } = require('../scripts/lib/stocks');

// 2026-11-30 09:00 KST 장 시작, 15:30 KST 장 마감
const SESSION_START = Date.UTC(2026, 10, 30, 0, 0) / 1000;
const SESSION_END = Date.UTC(2026, 10, 30, 6, 30) / 1000;

function chart(closes) {
  const day = 24 * 60 * 60;
  return {
    chart: {
      result: [{
        meta: {
          currency: 'KRW',
          exchangeTimezoneName: 'Asia/Seoul',
          currentTradingPeriod: { regular: { start: SESSION_START, end: SESSION_END } },
        },
        timestamp: closes.map((_, index) => SESSION_START - (closes.length - 1 - index) * day),
        indicators: { quote: [{ close: closes }] },
      }],
    },
  };
}

test('장 마감 후에는 오늘 종가를 쓴다', () => {
  const quote = parseChart(chart([100, 110]), (SESSION_END + 60) * 1000);
  assert.equal(quote.date, '2026-11-30');
  assert.equal(quote.close, 110);
  assert.equal(quote.changePercent.toFixed(2), '10.00');
});

test('장중에는 진행 중인 오늘 봉을 빼고 직전 거래일 종가를 쓴다', () => {
  const quote = parseChart(chart([90, 100, 110]), (SESSION_START + 3600) * 1000);
  assert.equal(quote.date, '2026-11-29');
  assert.equal(quote.close, 100);
  assert.equal(quote.previousClose, 90);
});

test('장 마감 후 일봉 종가가 비어 있으면 regularMarketPrice를 쓴다', () => {
  const data = chart([100, null]);
  data.chart.result[0].meta.regularMarketPrice = 120;
  data.chart.result[0].meta.regularMarketTime = SESSION_END + 120;
  // 다음 날 장 시작 전(세션 정보가 다음 날로 넘어간 상태)
  data.chart.result[0].meta.currentTradingPeriod.regular = { start: SESSION_START + 86400, end: SESSION_END + 86400 };
  const quote = parseChart(data, (SESSION_END + 3 * 3600) * 1000);
  assert.equal(quote.date, '2026-11-30');
  assert.equal(quote.close, 120);
  assert.equal(quote.previousClose, 100);
});

test('장중에는 실시간 가격(regularMarketPrice)을 종가로 쓰지 않는다', () => {
  const data = chart([90, 100, null]);
  data.chart.result[0].meta.regularMarketPrice = 999;
  data.chart.result[0].meta.regularMarketTime = SESSION_START + 3600;
  const quote = parseChart(data, (SESSION_START + 3600) * 1000);
  assert.equal(quote.close, 100);
});

test('null 종가는 건너뛰고 데이터가 부족하면 실패한다', () => {
  assert.equal(parseChart(chart([90, null, 110]), (SESSION_END + 60) * 1000).previousClose, 90);
  assert.throws(() => parseChart(chart([110]), (SESSION_END + 60) * 1000), /부족/);
  assert.throws(() => parseChart({ chart: { result: null, error: { description: 'No data' } } }, 0), /No data/);
});

test('RSS를 최신순으로 정리하고 출처와 중복을 처리한다', () => {
  const item = (title, source, date, link = 'https://news.google.com/a') =>
    `<item><title>${title} - ${source}</title><link>${link}</link><pubDate>${date}</pubDate><source url="https://x">${source}</source></item>`;
  const xml = `<rss><channel>
    ${item('오래된 &amp; 기사', '갑일보', 'Fri, 27 Nov 2026 01:00:00 GMT')}
    ${item('최신 기사', '을뉴스', 'Sun, 29 Nov 2026 01:00:00 GMT')}
    ${item('최신 기사', '병뉴스', 'Sun, 29 Nov 2026 00:00:00 GMT')}
    ${item('위험한 링크', '정일보', 'Sat, 28 Nov 2026 01:00:00 GMT', 'javascript:alert(1)')}
    ${item('중간 기사', '무일보', 'Sat, 28 Nov 2026 01:00:00 GMT')}
  </channel></rss>`;

  const news = parseNewsRss(xml, 3);
  assert.deepEqual(news.map((n) => n.title), ['최신 기사', '중간 기사', '오래된 & 기사']);
  assert.equal(news[0].source, '을뉴스');
});

test('가격은 통화에 맞게 표시한다', () => {
  assert.equal(formatPrice(191700, 'KRW'), '191,700원');
  assert.equal(formatPrice(148.77000427, 'USD'), '$148.77');
});

test('매일주식 글은 빌드 가능한 형식이고 뉴스 제목의 마크다운과 HTML은 무력화한다', () => {
  const entries = STOCKS.map((stock, index) => ({
    stock,
    quote: index === 2 ? null : { currency: 'USD', date: '2026-11-27', close: 150.49, previousClose: 149.3, changePercent: 0.797 },
    news: index === 1 ? [] : [{
      title: '**굵게** [가짜](javascript:alert(1)) <script>x</script> | 표',
      link: 'https://news.google.com/a?b=1&c=2',
      source: '일보',
      published: Date.UTC(2026, 10, 29, 1),
    }],
  }));

  const source = buildStockPost(entries, '2026-11-30');
  const { data, body } = parseFrontmatter(source);
  assert.equal(data.title, '매일주식(일반) 11월 30일');
  assert.equal(data.date, '2026-11-30');
  assert.deepEqual(data.tags, ['주식', '엔비디아', '삼성전자', 'SK하이닉스']);

  const html = markdownToHtml(body);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(!html.includes('<strong>굵게</strong>'));
  assert.ok(html.includes('<a href="https://news.google.com/a?b=1&amp;c=2">일보</a>'));
  assert.ok(html.includes('+0.80%'));
  assert.ok(html.includes('수집 실패'));
  assert.ok(html.includes('최신 뉴스를 가져오지 못했습니다.'));
  assert.equal(stockPostSlug('2026-11-30'), '매일주식-일반-2026-11-30');
});

