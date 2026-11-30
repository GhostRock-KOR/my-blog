'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { formatDate, renderTemplate } = require('../scripts/lib/render');

test('이중 중괄호는 이스케이프하고 삼중 중괄호는 그대로 넣는다', () => {
  assert.equal(renderTemplate('{{a}} {{{b}}}', { a: '<i>', b: '<i>' }), '&lt;i&gt; <i>');
});

test('삽입된 값 안의 템플릿 문법은 다시 해석하지 않는다', () => {
  assert.equal(renderTemplate('{{{body}}}', { body: '{{secret}}', secret: 'x' }), '{{secret}}');
});

test('없는 템플릿 값은 오류로 처리한다', () => {
  assert.throws(() => renderTemplate('{{missing}}', {}), /missing/);
  assert.throws(() => renderTemplate('{{constructor}}', {}), /constructor/);
});

test('날짜를 한국어로 표시한다', () => {
  assert.equal(formatDate('2026-01-05'), '2026년 1월 5일');
});
