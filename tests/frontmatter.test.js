'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseFrontmatter } = require('../scripts/lib/frontmatter');

test('프론트매터의 모든 항목을 파싱한다', () => {
  const { data, body } = parseFrontmatter(`---
title: "제목: 부제"
date: 2026-11-24
description: 요약
tags: [하나, "둘, 셋"]
draft: true
---

본문`);
  assert.deepEqual(data, {
    title: '제목: 부제',
    date: '2026-11-24',
    description: '요약',
    tags: ['하나', '둘, 셋'],
    draft: true,
  });
  assert.equal(body.trim(), '본문');
});

test('CRLF와 BOM을 처리한다', () => {
  const { data } = parseFrontmatter('﻿---\r\ntitle: 제목\r\ndate: 2026-01-02\r\n---\r\n본문');
  assert.equal(data.title, '제목');
});

test('잘못된 프론트매터는 오류로 처리한다', () => {
  assert.throws(() => parseFrontmatter('본문'), /프론트매터가 없습니다/);
  assert.throws(() => parseFrontmatter('---\ntitle: 제목\n'), /닫는/);
  assert.throws(() => parseFrontmatter('---\ndate: 2026-01-01\n---\n'), /title/);
  assert.throws(() => parseFrontmatter('---\ntitle: 제목\n---\n'), /date/);
  assert.throws(() => parseFrontmatter('---\ntitle: 제목\ndate: 2026-02-30\n---\n'), /유효한/);
  assert.throws(() => parseFrontmatter('---\ntitle: 제목\ndate: 2026-02-03\ndraft: maybe\n---\n'), /draft/);
});
