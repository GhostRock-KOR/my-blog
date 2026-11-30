'use strict';

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const ALLOWED_SCHEMES = new Set(['http', 'https', 'mailto']);
const PUNCTUATION = /[!-/:-@[-`{-~]/;
const WORD_CHAR = /[\p{L}\p{N}]/u;

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const FENCE = /^( {0,3})(`{3,}|~{3,})[ \t]*(.*)$/;
const INDENTED_CODE = /^(?: {4}|\t)/;
const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])( +|$)/;
const TABLE_DELIMITER = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

// 브라우저는 URL의 제어 문자와 공백을 무시하므로 제거한 값으로 스킴을 판단한다.
function safeUrl(url) {
  const compact = url.replace(/[\u0000- \u007f-\u009f]/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact);
  if (scheme && !ALLOWED_SCHEMES.has(scheme[1].toLowerCase())) return null;
  return url;
}

function runLength(text, index, char) {
  let end = index;
  while (text[end] === char) end += 1;
  return end - index;
}

function codeSpanAt(text, index) {
  const size = runLength(text, index, '`');
  let cursor = index + size;
  while (cursor < text.length) {
    if (text[cursor] !== '`') {
      cursor += 1;
      continue;
    }
    const closing = runLength(text, cursor, '`');
    if (closing === size) return { content: text.slice(index + size, cursor), end: cursor + size };
    cursor += closing;
  }
  return null;
}

function normalizeCode(content) {
  const flat = content.replace(/\n/g, ' ');
  if (flat.length > 2 && flat.startsWith(' ') && flat.endsWith(' ') && flat.trim()) {
    return flat.slice(1, -1);
  }
  return flat;
}

function findEmphasisEnd(text, delimiter, from) {
  const char = delimiter[0];
  let cursor = from;

  while (cursor < text.length) {
    if (text[cursor] === '\\') {
      cursor += 2;
    } else if (text[cursor] === '`') {
      const span = codeSpanAt(text, cursor);
      cursor = span ? span.end : cursor + runLength(text, cursor, '`');
    } else if (text[cursor] === char) {
      const size = runLength(text, cursor, char);
      if (size < delimiter.length || (delimiter.length === 1 && size === 2)) {
        cursor += size;
        continue;
      }
      const position = cursor + size - delimiter.length;
      const before = text[position - 1];
      const after = text[position + delimiter.length];
      const validClose = position > from && before && !/\s/.test(before);
      const validUnderscore = char !== '_' || !after || !WORD_CHAR.test(after);
      if (validClose && validUnderscore) return position;
      cursor += size;
    } else {
      cursor += 1;
    }
  }
  return -1;
}

function findLabelEnd(text, start) {
  let depth = 0;
  let cursor = start;
  while (cursor < text.length) {
    const char = text[cursor];
    if (char === '\\') {
      cursor += 2;
      continue;
    }
    if (char === '`') {
      const span = codeSpanAt(text, cursor);
      cursor = span ? span.end : cursor + runLength(text, cursor, '`');
      continue;
    }
    if (char === '[') depth += 1;
    if (char === ']') {
      depth -= 1;
      if (depth === 0) return cursor;
    }
    cursor += 1;
  }
  return -1;
}

function unescapePunctuation(value) {
  return value.replace(/\\([!-/:-@[-`{-~])/g, '$1');
}

function parseLinkTarget(text, start) {
  if (text[start] !== '(') return null;
  let cursor = start + 1;
  const skipSpaces = () => {
    while (/[ \t\n]/.test(text[cursor] ?? '')) cursor += 1;
  };

  skipSpaces();
  let url = '';
  if (text[cursor] === '<') {
    const close = text.indexOf('>', cursor);
    if (close === -1) return null;
    url = text.slice(cursor + 1, close);
    cursor = close + 1;
  } else {
    const urlStart = cursor;
    let depth = 0;
    while (cursor < text.length && !/[ \t\n]/.test(text[cursor])) {
      if (text[cursor] === '\\') cursor += 1;
      else if (text[cursor] === '(') depth += 1;
      else if (text[cursor] === ')') {
        if (depth === 0) break;
        depth -= 1;
      }
      cursor += 1;
    }
    url = text.slice(urlStart, cursor);
  }

  skipSpaces();
  let title = '';
  if (text[cursor] === '"' || text[cursor] === "'") {
    const quote = text[cursor];
    let close = cursor + 1;
    while (close < text.length && text[close] !== quote) close += text[close] === '\\' ? 2 : 1;
    if (close >= text.length) return null;
    title = text.slice(cursor + 1, close);
    cursor = close + 1;
    skipSpaces();
  }

  if (text[cursor] !== ')') return null;
  return { url: unescapePunctuation(url), title: unescapePunctuation(title), end: cursor + 1 };
}

function renderImage(label, target) {
  const url = safeUrl(target.url);
  if (url === null) return escapeHtml(label);
  const title = target.title ? ` title="${escapeHtml(target.title)}"` : '';
  return `<img src="${escapeHtml(url)}" alt="${escapeHtml(label)}"${title} loading="lazy">`;
}

function renderLink(label, target) {
  const content = renderInline(label, { noLinks: true });
  const url = safeUrl(target.url);
  if (url === null) return content;
  const title = target.title ? ` title="${escapeHtml(target.title)}"` : '';
  return `<a href="${escapeHtml(url)}"${title}>${content}</a>`;
}

function renderEmphasis(text, index, options) {
  const char = text[index];
  const size = runLength(text, index, char);
  const before = text[index - 1];

  if (char === '_' && before && WORD_CHAR.test(before)) return { html: escapeHtml(char.repeat(size)), end: index + size };

  for (let length = Math.min(size, 3); length >= 1; length -= 1) {
    const start = index + length;
    if (!text[start] || /\s/.test(text[start])) continue;
    const close = findEmphasisEnd(text, char.repeat(length), start);
    if (close === -1) continue;

    const inner = renderInline(text.slice(start, close), options);
    const html = { 1: `<em>${inner}</em>`, 2: `<strong>${inner}</strong>`, 3: `<strong><em>${inner}</em></strong>` }[length];
    return { html, end: close + length };
  }
  return { html: escapeHtml(char.repeat(size)), end: index + size };
}

function renderInline(text, options = {}) {
  let html = '';
  let index = 0;

  while (index < text.length) {
    const char = text[index];

    if (char === '\\') {
      const next = text[index + 1];
      if (next === '\n') {
        html += '<br>\n';
        index += 2;
      } else if (next && PUNCTUATION.test(next)) {
        html += escapeHtml(next);
        index += 2;
      } else {
        html += '\\';
        index += 1;
      }
    } else if (char === '`') {
      const span = codeSpanAt(text, index);
      if (span) {
        html += `<code>${escapeHtml(normalizeCode(span.content))}</code>`;
        index = span.end;
      } else {
        const size = runLength(text, index, '`');
        html += '`'.repeat(size);
        index += size;
      }
    } else if ((char === '!' && text[index + 1] === '[') || (char === '[' && !options.noLinks)) {
      const isImage = char === '!';
      const labelStart = index + (isImage ? 1 : 0);
      const labelEnd = findLabelEnd(text, labelStart);
      const target = labelEnd === -1 ? null : parseLinkTarget(text, labelEnd + 1);
      if (target) {
        const label = text.slice(labelStart + 1, labelEnd);
        html += isImage ? renderImage(label, target) : renderLink(label, target);
        index = target.end;
      } else {
        html += escapeHtml(char);
        index += 1;
      }
    } else if (char === '*' || char === '_') {
      const result = renderEmphasis(text, index, options);
      html += result.html;
      index = result.end;
    } else if (char === ' ') {
      const size = runLength(text, index, ' ');
      if (size >= 2 && text[index + size] === '\n') {
        html += '<br>\n';
        index += size + 1;
      } else {
        html += ' '.repeat(size);
        index += size;
      }
    } else {
      html += escapeHtml(char);
      index += 1;
    }
  }
  return html;
}

function expandIndent(line) {
  const leading = /^[ \t]*/.exec(line)[0];
  let width = 0;
  for (const char of leading) width += char === '\t' ? 4 - (width % 4) : 1;
  return ' '.repeat(width) + line.slice(leading.length);
}

function isBlank(line) {
  return line.trim() === '';
}

function indentOf(line) {
  return /^ */.exec(line)[0].length;
}

function matchFence(line) {
  const match = FENCE.exec(line);
  if (!match) return null;
  if (match[2][0] === '`' && match[3].includes('`')) return null;
  return { indent: match[1].length, marker: match[2], info: match[3].trim() };
}

function matchListItem(line) {
  if (HR.test(line)) return null;
  const match = LIST_ITEM.exec(line);
  if (!match) return null;

  const [, indent, marker, spaces] = match;
  const ordered = /\d/.test(marker);
  const base = indent.length + marker.length;
  const contentOffset = spaces.length >= 1 && spaces.length <= 4 && line.length > base + spaces.length
    ? base + spaces.length
    : base + 1;

  return {
    ordered,
    delimiter: marker[marker.length - 1],
    start: ordered ? parseInt(marker, 10) : 1,
    contentOffset,
    content: line.slice(contentOffset),
  };
}

function isBlockStart(line) {
  if (HEADING.test(line) || HR.test(line) || QUOTE.test(line) || matchFence(line)) return true;
  const item = matchListItem(line);
  return Boolean(item && item.content.trim() && (!item.ordered || item.start === 1));
}

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);

  const cells = [];
  let current = '';
  for (let index = 0; index < row.length; index += 1) {
    if (row[index] === '\\' && row[index + 1] === '|') {
      current += '\\|';
      index += 1;
    } else if (row[index] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += row[index];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableStart(lines, index) {
  const header = lines[index];
  const delimiter = lines[index + 1];
  if (!header?.includes('|') || !delimiter?.includes('|') || !delimiter.includes('-')) return false;
  if (!TABLE_DELIMITER.test(delimiter)) return false;
  return splitRow(header).length === splitRow(delimiter).length;
}

function parseFencedCode(lines, start, fence) {
  const content = [];
  let index = start + 1;
  const closing = new RegExp(`^ {0,3}${fence.marker[0]}{${fence.marker.length},}[ \\t]*$`);

  while (index < lines.length && !closing.test(lines[index])) {
    const strip = Math.min(fence.indent, indentOf(lines[index]));
    content.push(lines[index].slice(strip));
    index += 1;
  }

  const language = /^[\w+#.-]+/.exec(fence.info)?.[0];
  const className = language ? ` class="language-${escapeHtml(language)}"` : '';
  const code = content.length ? `${escapeHtml(content.join('\n'))}\n` : '';
  return { html: `<pre tabindex="0"><code${className}>${code}</code></pre>`, next: index + 1 };
}

function parseIndentedCode(lines, start) {
  const content = [];
  let index = start;
  while (index < lines.length && (INDENTED_CODE.test(lines[index]) || isBlank(lines[index]))) {
    content.push(lines[index].replace(INDENTED_CODE, ''));
    index += 1;
  }
  while (content.length && isBlank(content[content.length - 1])) content.pop();
  return { html: `<pre tabindex="0"><code>${escapeHtml(content.join('\n'))}\n</code></pre>`, next: index };
}

function parseQuote(lines, start) {
  const content = [];
  let index = start;
  while (index < lines.length) {
    const line = lines[index];
    if (QUOTE.test(line)) {
      content.push(line.replace(QUOTE, ''));
    } else if (!isBlank(line) && content.length && !isBlank(content[content.length - 1]) && !isBlockStart(line)) {
      content.push(line.trim());
    } else {
      break;
    }
    index += 1;
  }
  return { html: `<blockquote>\n${renderBlocks(content)}\n</blockquote>`, next: index };
}

function hasBlankOutsideFence(lines) {
  let fence = null;
  return lines.some((line, index) => {
    const opened = matchFence(line);
    if (fence) {
      if (opened && opened.marker[0] === fence.marker[0] && opened.marker.length >= fence.marker.length && !opened.info) {
        fence = null;
      }
      return false;
    }
    if (opened) {
      fence = opened;
      return false;
    }
    return isBlank(line) && index < lines.length - 1;
  });
}

function parseList(lines, start) {
  const first = matchListItem(expandIndent(lines[start]));
  const sameList = (item) => item && item.ordered === first.ordered && item.delimiter === first.delimiter;
  const items = [];
  let loose = false;
  let index = start;

  while (index < lines.length) {
    const item = matchListItem(expandIndent(lines[index]));
    if (!sameList(item)) break;

    const itemLines = [item.content];
    index += 1;

    while (index < lines.length) {
      const current = expandIndent(lines[index]);

      if (isBlank(current)) {
        let next = index;
        while (next < lines.length && isBlank(lines[next])) next += 1;
        if (next >= lines.length) {
          index = next;
          break;
        }
        const following = expandIndent(lines[next]);
        if (indentOf(following) >= item.contentOffset) {
          for (let blank = index; blank < next; blank += 1) itemLines.push('');
          index = next;
          continue;
        }
        if (sameList(matchListItem(following))) {
          loose = true;
          index = next;
        }
        break;
      }

      if (indentOf(current) >= item.contentOffset) {
        itemLines.push(current.slice(item.contentOffset));
        index += 1;
      } else if (matchListItem(current) || isBlockStart(current)) {
        break;
      } else {
        itemLines.push(current.trim());
        index += 1;
      }
    }

    if (hasBlankOutsideFence(itemLines)) loose = true;
    items.push(itemLines);
  }

  const body = items.map((itemLines) => `<li>${renderBlocks(itemLines, { tight: !loose })}</li>`).join('\n');
  const tag = first.ordered ? 'ol' : 'ul';
  const startAttr = first.ordered && first.start !== 1 ? ` start="${first.start}"` : '';
  return { html: `<${tag}${startAttr}>\n${body}\n</${tag}>`, next: index };
}

function parseTable(lines, start) {
  const header = splitRow(lines[start]);
  const alignments = splitRow(lines[start + 1]).map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return left ? 'left' : null;
  });
  const cell = (tag, value, column) => {
    const style = alignments[column] ? ` style="text-align:${alignments[column]}"` : '';
    return `<${tag}${style}>${renderInline(value ?? '')}</${tag}>`;
  };

  const rows = [];
  let index = start + 2;
  while (index < lines.length && !isBlank(lines[index]) && lines[index].includes('|') && !isBlockStart(lines[index])) {
    const values = splitRow(lines[index]);
    rows.push(`<tr>${header.map((_, column) => cell('td', values[column], column)).join('')}</tr>`);
    index += 1;
  }

  const head = `<thead><tr>${header.map((value, column) => cell('th', value, column)).join('')}</tr></thead>`;
  const body = rows.length ? `<tbody>${rows.join('')}</tbody>` : '';
  return {
    html: `<div class="table-scroll" tabindex="0" role="region" aria-label="표"><table>${head}${body}</table></div>`,
    next: index,
  };
}

function parseParagraph(lines, start, tight) {
  const content = [];
  let index = start;
  while (index < lines.length && !isBlank(lines[index])) {
    if (index > start && (isBlockStart(lines[index]) || isTableStart(lines, index))) break;
    content.push(lines[index].replace(/^[ \t]+/, ''));
    index += 1;
  }
  const inline = renderInline(content.join('\n').trimEnd());
  return { html: tight ? inline : `<p>${inline}</p>`, next: index };
}

function renderBlocks(lines, options = {}) {
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (isBlank(line)) {
      index += 1;
      continue;
    }

    let result;
    const fence = matchFence(line);
    const heading = HEADING.exec(line);

    if (fence) {
      result = parseFencedCode(lines, index, fence);
    } else if (INDENTED_CODE.test(line)) {
      result = parseIndentedCode(lines, index);
    } else if (heading) {
      const level = heading[1].length;
      const text = (heading[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '').trim();
      result = { html: `<h${level}>${renderInline(text)}</h${level}>`, next: index + 1 };
    } else if (HR.test(line)) {
      result = { html: '<hr>', next: index + 1 };
    } else if (QUOTE.test(line)) {
      result = parseQuote(lines, index);
    } else if (matchListItem(expandIndent(line))) {
      result = parseList(lines, index);
    } else if (isTableStart(lines, index)) {
      result = parseTable(lines, index);
    } else {
      result = parseParagraph(lines, index, options.tight);
    }

    blocks.push(result.html);
    index = result.next;
  }
  return blocks.join('\n');
}

function markdownToHtml(source) {
  const lines = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  return renderBlocks(lines);
}

module.exports = { escapeHtml, markdownToHtml };
