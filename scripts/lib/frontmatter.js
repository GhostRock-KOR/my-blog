'use strict';

function unquote(value) {
  const match = /^(["'])(.*)\1$/.exec(value);
  return match ? match[2] : value;
}

function parseArray(value) {
  const inner = value.slice(1, -1);
  const items = [];
  let current = '';
  let quote = null;

  for (const char of inner) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ',') {
      items.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  items.push(current.trim());
  return items.filter(Boolean);
}

function isValidDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseFields(lines) {
  const fields = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon === -1) throw new Error(`프론트매터 형식이 잘못되었습니다: "${trimmed}"`);
    fields[trimmed.slice(0, colon).trim()] = trimmed.slice(colon + 1).trim();
  }
  return fields;
}

function parseTags(raw) {
  if (raw === undefined || raw === '') return [];
  if (raw.startsWith('[') && raw.endsWith(']')) return parseArray(raw);
  throw new Error('tags는 [태그1, 태그2] 형식이어야 합니다.');
}

function parseDraft(raw) {
  if (raw === undefined || raw === 'false') return false;
  if (raw === 'true') return true;
  throw new Error('draft는 true 또는 false여야 합니다.');
}

function parseFrontmatter(source) {
  const lines = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  if (lines[0].trim() !== '---') throw new Error('프론트매터가 없습니다.');

  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  if (end === -1) throw new Error('프론트매터의 닫는 ---가 없습니다.');

  const fields = parseFields(lines.slice(1, end));
  const title = unquote(fields.title ?? '').trim();
  const date = unquote(fields.date ?? '').trim();

  if (!title) throw new Error('필수 항목 title이 없습니다.');
  if (!date) throw new Error('필수 항목 date가 없습니다.');
  if (!isValidDate(date)) throw new Error(`date가 유효한 YYYY-MM-DD 날짜가 아닙니다: "${date}"`);

  return {
    data: {
      title,
      date,
      description: unquote(fields.description ?? '').trim(),
      tags: parseTags(fields.tags),
      draft: parseDraft(fields.draft),
    },
    body: lines.slice(end + 1).join('\n'),
  };
}

module.exports = { parseFrontmatter };
