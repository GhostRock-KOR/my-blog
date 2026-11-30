'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { markdownToHtml: md } = require('../scripts/lib/markdown');

test('제목과 문단', () => {
  assert.equal(md('# 제목\n\n문단\n둘째 줄'), '<h1>제목</h1>\n<p>문단\n둘째 줄</p>');
  assert.equal(md('### C# ###'), '<h3>C#</h3>');
});

test('강조', () => {
  assert.equal(md('*a* **b** ***c***'), '<p><em>a</em> <strong>b</strong> <strong><em>c</em></strong></p>');
  assert.equal(md('**굵게**는 조사와 붙는다'), '<p><strong>굵게</strong>는 조사와 붙는다</p>');
  assert.equal(md('**a *b***'), '<p><strong>a <em>b</em></strong></p>');
  assert.equal(md('snake_case_name'), '<p>snake_case_name</p>');
  assert.equal(md('2 * 3 * 4'), '<p>2 * 3 * 4</p>');
  assert.equal(md('\\*문자\\*'), '<p>*문자*</p>');
});

test('링크와 이미지', () => {
  assert.equal(md('[글](https://a.test/x_(y) "제목")'), '<p><a href="https://a.test/x_(y)" title="제목">글</a></p>');
  assert.equal(md('![그림](a.png)'), '<p><img src="a.png" alt="그림" loading="lazy"></p>');
  assert.equal(md('[**굵게**](/a)'), '<p><a href="/a"><strong>굵게</strong></a></p>');
});

test('코드 안의 문법은 해석하지 않고 이스케이프한다', () => {
  assert.equal(md('`**a** <b>`'), '<p><code>**a** &lt;b&gt;</code></p>');
  assert.equal(md('`` a`b ``'), '<p><code>a`b</code></p>');
  assert.equal(
    md('```js\n# 제목 아님\n<script>\n\n**x**\n```'),
    '<pre tabindex="0"><code class="language-js"># 제목 아님\n&lt;script&gt;\n\n**x**\n</code></pre>',
  );
  assert.equal(md('    code <a>'), '<pre tabindex="0"><code>code &lt;a&gt;\n</code></pre>');
});

test('목록', () => {
  assert.equal(md('- a\n- b'), '<ul>\n<li>a</li>\n<li>b</li>\n</ul>');
  assert.equal(md('3. a\n4. b'), '<ol start="3">\n<li>a</li>\n<li>b</li>\n</ol>');
  assert.equal(md('- a\n  - b\n- c'), '<ul>\n<li>a\n<ul>\n<li>b</li>\n</ul></li>\n<li>c</li>\n</ul>');
  assert.equal(md('- a\n\n- b'), '<ul>\n<li><p>a</p></li>\n<li><p>b</p></li>\n</ul>');
  assert.equal(md('- a\n\t- b'), '<ul>\n<li>a\n<ul>\n<li>b</li>\n</ul></li>\n</ul>');
  assert.equal(
    md('- a\n  ```\n  x\n\n  y\n  ```'),
    '<ul>\n<li>a\n<pre tabindex="0"><code>x\n\ny\n</code></pre></li>\n</ul>',
  );
});

test('인용과 구분선', () => {
  assert.equal(md('> a\n>\n> b'), '<blockquote>\n<p>a</p>\n<p>b</p>\n</blockquote>');
  assert.equal(md('> > a'), '<blockquote>\n<blockquote>\n<p>a</p>\n</blockquote>\n</blockquote>');
  assert.equal(md('---'), '<hr>');
  assert.equal(md('- - -'), '<hr>');
});

test('표', () => {
  const html = md('| a | b | c |\n| :-- | :-: | --: |\n| 1 | **2** | x\\|y |');
  assert.match(html, /<th style="text-align:left">a<\/th>/);
  assert.match(html, /<th style="text-align:center">b<\/th>/);
  assert.match(html, /<td style="text-align:right">x\|y<\/td>/);
  assert.match(html, /<strong>2<\/strong>/);
  assert.equal(md('a | b\n문단'), '<p>a | b\n문단</p>');
});

test('XSS 입력을 차단한다', () => {
  assert.equal(md('<script>alert(1)</script>'), '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  for (const url of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x']) {
    const html = md(`[글](<${url}>)`);
    assert.equal(html, '<p>글</p>', url);
  }
  assert.doesNotMatch(md('![x](javascript:alert(1))'), /<img/);
  assert.equal(
    md('![" onerror="alert(1)](a.png)'),
    '<p><img src="a.png" alt="&quot; onerror=&quot;alert(1)" loading="lazy"></p>',
  );
  assert.doesNotMatch(md('[a](x "\\" onclick=\\"y")'), /title="[^"]*" onclick/);
});

test('허용된 URL은 유지한다', () => {
  assert.match(md('[a](mailto:a@b.test)'), /href="mailto:a@b.test"/);
  assert.match(md('[a](../b/)'), /href="..\/b\/"/);
  assert.match(md('[a](#c)'), /href="#c"/);
});

test('닫히지 않은 문법은 그대로 둔다', () => {
  assert.equal(md('**닫히지 않음'), '<p>**닫히지 않음</p>');
  assert.equal(md('[링크](없음'), '<p>[링크](없음</p>');
  assert.equal(md('`코드'), '<p>`코드</p>');
});
