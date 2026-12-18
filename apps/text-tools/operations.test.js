'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { OPERATION_GROUPS, transform, statistics } = require('./operations.js')

test('大小写转换', () => {
  assert.equal(transform('uppercase', 'Abc 中文'), 'ABC 中文')
  assert.equal(transform('lowercase', 'AbC'), 'abc')
  assert.equal(transform('invertCase', 'AbC1中'), 'aBc1中')
})

test('行处理：排序、去重、去空行与去空白', () => {
  assert.equal(transform('sortAsc', 'b\na\n10\n2'), '2\n10\na\nb')
  assert.equal(transform('sortDesc', 'b\na\nc'), 'c\nb\na')
  assert.equal(transform('dedupe', 'a\nb\na\nc\nb'), 'a\nb\nc')
  assert.equal(transform('dedupeSort', 'b\na\nb'), 'a\nb')
  assert.equal(transform('reverseLines', 'a\nb\nc'), 'c\nb\na')
  assert.equal(transform('removeEmptyLines', 'a\n\n  \nb'), 'a\nb')
  assert.equal(transform('trimLines', ' a \n\tb\t'), 'a\nb')
  assert.equal(transform('collapseSpaces', 'a  \t b'), 'a b')
})

test('缩进与换行符', () => {
  assert.equal(transform('addIndent', 'a\n\nb', { indent: '2' }), '  a\n\n  b')
  assert.equal(transform('addIndent', 'a', { indent: 'tab' }), '\ta')
  assert.equal(transform('removeIndent', '  a\n    b\nc', { indent: '2' }), 'a\n  b\nc')
  assert.equal(transform('removeIndent', '\ta\n  b', { indent: 'tab' }), 'a\n  b')
  assert.equal(transform('toCRLF', 'a\nb\r\nc\rd'), 'a\r\nb\r\nc\r\nd')
  assert.equal(transform('toLF', 'a\r\nb\rc'), 'a\nb\nc')
})

test('JSON 与 HTML 转义', () => {
  assert.equal(transform('jsonEscape', 'a"b\\c\n'), 'a\\"b\\\\c\\n')
  assert.equal(transform('jsonUnescape', 'a\\"b\\\\c\\n'), 'a"b\\c\n')
  assert.equal(transform('jsonUnescape', '"a\\tb"'), 'a\tb')
  assert.throws(() => transform('jsonUnescape', 'bad"quote'), /JSON 反转义失败/)
  assert.equal(transform('htmlEscape', `<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;')
  assert.equal(transform('htmlUnescape', '&lt;a&gt; &amp;lt; &#x4e2d;&#25991;&nbsp;'), '<a> &lt; 中文\u00a0')
  assert.equal(transform('htmlUnescape', '&unknown; &#x110000;'), '&unknown; &#x110000;')
})

test('统计与未知操作', () => {
  assert.deepEqual(statistics(''), { lines: 0, chars: 0, bytes: 0 })
  assert.deepEqual(statistics('ab\n中文'), { lines: 2, chars: 5, bytes: 9 })
  assert.throws(() => transform('unknown', 'x'), /未知操作/)
  for (const group of OPERATION_GROUPS) {
    for (const item of group.items) {
      assert.equal(typeof transform(item.id, 'x'), 'string')
    }
  }
})
