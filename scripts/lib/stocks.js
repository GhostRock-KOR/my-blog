'use strict';

// 매일주식 글을 만드는 순수 함수 모음. 네트워크와 파일 접근은 scripts/update-stocks.js가 맡는다.

const STOCKS = [
  { name: '엔비디아', label: '엔비디아 (NVDA)', symbol: 'NVDA', query: '엔비디아' },
  { name: '삼성전자', label: '삼성전자', symbol: '005930.KS', query: '삼성전자' },
  { name: 'SK하이닉스', label: 'SK하이닉스', symbol: '000660.KS', query: 'SK하이닉스' },
];

const NEWS_PER_STOCK = 3;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 주어진 시각을 해당 시간대의 YYYY-MM-DD로 바꾼다.
function dateInZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function koreanDate(isoDate, withWeekday = false) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const text = `${month}월 ${day}일`;
  if (!withWeekday) return text;
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${year}년 ${text}(${weekday})`;
}

// Yahoo Finance chart API 응답에서 마지막으로 끝난 정규장의 종가와 그 전 거래일 종가를 꺼낸다.
// 장이 진행 중인 오늘 봉은 종가가 아니므로 제외한다.
function parseChart(json, nowMs) {
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error(json?.chart?.error?.description || '시세 응답 형식이 올바르지 않습니다.');

  const { meta, timestamp = [] } = result;
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const session = meta.currentTradingPeriod?.regular;
  const nowSec = nowMs / 1000;

  const zone = meta.exchangeTimezoneName;
  const marketOpen = Boolean(session && nowSec >= session.start && nowSec < session.end);

  const bars = timestamp
    .map((time, index) => ({ time, close: closes[index] }))
    .filter((bar) => typeof bar.close === 'number')
    .filter((bar) => !(session && bar.time >= session.start && nowSec < session.end));

  // 장 마감 직후에는 일봉 종가가 비어 있고 확정 종가가 meta.regularMarketPrice에만 있을 때가 있다.
  // 장이 열려 있지 않고 그 값이 마지막 일봉보다 늦은 날짜면 그날 종가로 쓴다.
  const lastBarDate = bars.length ? dateInZone(new Date(bars[bars.length - 1].time * 1000), zone) : '';
  if (!marketOpen && typeof meta.regularMarketPrice === 'number' && meta.regularMarketTime) {
    const marketDate = dateInZone(new Date(meta.regularMarketTime * 1000), zone);
    if (marketDate > lastBarDate) bars.push({ time: meta.regularMarketTime, close: meta.regularMarketPrice });
  }

  if (bars.length < 2) throw new Error('종가 데이터가 부족합니다.');

  const last = bars[bars.length - 1];
  const previous = bars[bars.length - 2];
  return {
    currency: meta.currency,
    date: dateInZone(new Date(last.time * 1000), zone),
    close: last.close,
    previousClose: previous.close,
    changePercent: ((last.close - previous.close) / previous.close) * 100,
  };
}

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (entity, code) => {
      if (code[0] === '#') {
        const number = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(number) ? String.fromCodePoint(number) : entity;
      }
      return XML_ENTITIES[code.toLowerCase()] ?? entity;
    })
    .trim();
}

function tagText(xml, tag) {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match ? decodeXml(match[1]) : '';
}

// Google 뉴스 RSS에서 최신순으로 기사 목록을 만든다. 같은 제목은 한 번만 넣는다.
function parseNewsRss(xml, limit = NEWS_PER_STOCK) {
  const items = [];
  const seen = new Set();

  for (const [, block] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const source = tagText(block, 'source');
    let title = tagText(block, 'title');
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const link = tagText(block, 'link');
    const published = Date.parse(tagText(block, 'pubDate'));

    if (!title || !/^https:\/\//.test(link) || Number.isNaN(published) || seen.has(title)) continue;
    seen.add(title);
    items.push({ title, link, source: source || '출처 미상', published });
  }

  return items.sort((a, b) => b.published - a.published).slice(0, limit);
}

// 뉴스 제목은 외부 입력이므로 마크다운 문법으로 해석되지 않게 이스케이프한다.
function escapeMarkdown(value) {
  return String(value).replace(/\s+/g, ' ').replace(/[\\`*_{}[\]()#+\-.!|<>~&]/g, '\\$&');
}

function formatPrice(value, currency) {
  if (currency === 'KRW') return `${Math.round(value).toLocaleString('ko-KR')}원`;
  const formatted = value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency === 'USD' ? `$${formatted}` : `${formatted} ${currency}`;
}

function formatChange(percent) {
  const sign = percent > 0 ? '+' : '';
  return `${sign}${percent.toFixed(2)}%`;
}

// 수집한 데이터로 매일주식 글(프론트매터 포함)을 만든다.
// entries: [{ stock, quote | null, news: [], quoteError?, newsError? }]
function buildStockPost(entries, postDate) {
  const title = postTitle(postDate);
  const lines = [
    '---',
    `title: ${title}`,
    `date: ${postDate}`,
    `description: ${entries.map((entry) => entry.stock.name).join(', ')}의 직전 거래일 종가와 종목별 최신 뉴스 ${NEWS_PER_STOCK}건을 자동으로 정리했습니다.`,
    `tags: [주식, ${entries.map((entry) => entry.stock.name).join(', ')}]`,
    '---',
    '',
    `${koreanDate(postDate, true)} 기준으로 공개 시세와 뉴스 검색 결과를 자동으로 모은 글입니다. 뉴스는 최신순 헤드라인이며 내용을 따로 검증하지 않았습니다.`,
    '',
    '## 직전 거래일 종가',
    '',
    '| 종목 | 기준일 | 종가 | 전일 대비 |',
    '| :--- | :--- | ---: | ---: |',
  ];

  for (const { stock, quote } of entries) {
    lines.push(quote
      ? `| ${stock.label} | ${koreanDate(quote.date)} | ${formatPrice(quote.close, quote.currency)} | ${formatChange(quote.changePercent)} |`
      : `| ${stock.label} | - | 수집 실패 | - |`);
  }

  lines.push('', '> 시세 출처: Yahoo Finance. 기준일은 각 거래소 현지 날짜입니다.');

  for (const { stock, news } of entries) {
    lines.push('', `## ${stock.name}`, '');
    if (!news.length) {
      lines.push('최신 뉴스를 가져오지 못했습니다.');
      continue;
    }
    news.forEach((item, index) => {
      const day = koreanDate(dateInZone(new Date(item.published), 'Asia/Seoul'));
      lines.push(`${index + 1}. **${day}:** ${escapeMarkdown(item.title)} ([${escapeMarkdown(item.source)}](${item.link}))`);
    });
  }

  lines.push('', '---', '', '이 글은 자동으로 생성됐으며 투자 권유가 아닙니다. 투자 판단 전에 거래소 공시와 원문을 확인하세요.', '');
  return lines.join('\n');
}

function postTitle(postDate) {
  return `매일주식(일반) ${koreanDate(postDate)}`;
}

function stockPostSlug(postDate) {
  return `매일주식-일반-${postDate}`;
}

module.exports = {
  STOCKS,
  buildStockPost,
  dateInZone,
  escapeMarkdown,
  formatChange,
  formatPrice,
  parseChart,
  parseNewsRss,
  postTitle,
  stockPostSlug,
};
