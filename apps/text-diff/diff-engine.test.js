'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { diffLines, diffSequence, splitLines, tokenizeLine } = require('./diff-engine.js')

function reconstruct(result) {
  const left = []
  const right = []
  for (const row of result.rows) {
    if (row.left) {
      left[row.left.number - 1] = row.left.text
      if (row.type === 'modified') {
        assert.equal(row.leftSegments.map(segment => segment.text).join(''), row.left.text)
      }
    }
    if (row.right) {
      right[row.right.number - 1] = row.right.text
      if (row.type === 'modified') {
        assert.equal(row.rightSegments.map(segment => segment.text).join(''), row.right.text)
      }
    }
  }
  return { left, right }
}

function assertStatsMatch(result) {
  const counts = { equal: 0, added: 0, removed: 0, modified: 0 }
  for (const row of result.rows) {
    counts[row.type] += 1
  }
  assert.equal(result.stats.unchanged, counts.equal)
  assert.equal(result.stats.added, counts.added)
  assert.equal(result.stats.removed, counts.removed)
  assert.equal(result.stats.modified, counts.modified)
  assert.equal(result.stats.hunks, counts.added + counts.removed + counts.modified > 0
    ? new Set(result.rows.filter(row => row.hunk !== null).map(row => row.hunk)).size
    : 0)
}

function minimalEdits(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1])
    }
  }
  const lcs = dp[a.length][b.length]
  return a.length + b.length - lcs * 2
}

function validateOps(a, b, ops) {
  const leftSeen = []
  const rightSeen = []
  let edits = 0
  for (const op of ops) {
    if (op.type === 'equal') {
      assert.equal(a[op.a], b[op.b])
      assert.equal(leftSeen.length, op.a)
      assert.equal(rightSeen.length, op.b)
      leftSeen.push(op.a)
      rightSeen.push(op.b)
    } else if (op.type === 'delete') {
      assert.equal(leftSeen.length, op.a)
      leftSeen.push(op.a)
      edits += 1
    } else if (op.type === 'insert') {
      assert.equal(rightSeen.length, op.b)
      rightSeen.push(op.b)
      edits += 1
    } else {
      assert.fail(`未知操作类型：${op.type}`)
    }
  }
  assert.deepEqual(leftSeen, Array.from({ length: a.length }, (_, i) => i))
  assert.deepEqual(rightSeen, Array.from({ length: b.length }, (_, i) => i))
  return edits
}

test('splitLines 统一换行符并区分空文本与空行', () => {
  assert.deepEqual(splitLines(''), [])
  assert.deepEqual(splitLines(null), [])
  assert.deepEqual(splitLines('a'), ['a'])
  assert.deepEqual(splitLines('a\nb'), ['a', 'b'])
  assert.deepEqual(splitLines('a\r\nb\rc'), ['a', 'b', 'c'])
  assert.deepEqual(splitLines('a\n'), ['a', ''])
  assert.deepEqual(splitLines('\n'), ['', ''])
})

test('相同文本全部为 equal，行号连续', () => {
  const result = diffLines('第一行\nsecond line\n第三行', '第一行\r\nsecond line\r第三行')
  assert.deepEqual(result.stats, { added: 0, removed: 0, modified: 0, unchanged: 3, hunks: 0 })
  assert.deepEqual(result.rows.map(row => row.type), ['equal', 'equal', 'equal'])
  assert.deepEqual(result.rows.map(row => row.hunk), [null, null, null])
  assert.deepEqual(result.rows.map(row => row.left.number), [1, 2, 3])
  assert.deepEqual(result.rows.map(row => row.right.number), [1, 2, 3])
  assert.deepEqual(reconstruct(result), {
    left: ['第一行', 'second line', '第三行'],
    right: ['第一行', 'second line', '第三行']
  })
})

test('两侧都为空时没有差异行', () => {
  const result = diffLines('', '')
  assert.deepEqual(result.rows, [])
  assert.deepEqual(result.stats, { added: 0, removed: 0, modified: 0, unchanged: 0, hunks: 0 })
})

test('纯新增与纯删除按行对齐并保留占位', () => {
  const result = diffLines('one\nthree', 'one\ntwo\nthree\nfour')
  assert.deepEqual(result.rows.map(row => row.type), ['equal', 'added', 'equal', 'added'])
  assert.deepEqual(result.stats, { added: 2, removed: 0, modified: 0, unchanged: 2, hunks: 2 })
  assert.equal(result.rows[1].left, null)
  assert.deepEqual(result.rows[1].right, { number: 2, text: 'two' })
  assert.equal(result.rows[3].left, null)
  assert.deepEqual(result.rows[3].right, { number: 4, text: 'four' })
  assert.deepEqual(reconstruct(result), {
    left: ['one', 'three'],
    right: ['one', 'two', 'three', 'four']
  })

  const removed = diffLines('a\nb\nc', 'a\nc')
  assert.deepEqual(removed.rows.map(row => row.type), ['equal', 'removed', 'equal'])
  assert.deepEqual(removed.rows[1].left, { number: 2, text: 'b' })
  assert.equal(removed.rows[1].right, null)
  assertStatsMatch(removed)
})

test('修改行拆成行内片段，词元差异只高亮变化部分', () => {
  const result = diffLines('color: red;\nhello world', 'color: blue;\nhello brave world')
  assert.deepEqual(result.rows.map(row => row.type), ['modified', 'modified'])
  assert.deepEqual(result.stats, { added: 0, removed: 0, modified: 2, unchanged: 0, hunks: 1 })
  assert.deepEqual(result.rows[0].leftSegments, [
    { type: 'equal', text: 'color: ' },
    { type: 'removed', text: 'red' },
    { type: 'equal', text: ';' }
  ])
  assert.deepEqual(result.rows[0].rightSegments, [
    { type: 'equal', text: 'color: ' },
    { type: 'added', text: 'blue' },
    { type: 'equal', text: ';' }
  ])
  assert.deepEqual(result.rows[1].leftSegments, [{ type: 'equal', text: 'hello world' }])
  assert.deepEqual(result.rows[1].rightSegments, [
    { type: 'equal', text: 'hello ' },
    { type: 'added', text: 'brave ' },
    { type: 'equal', text: 'world' }
  ])
})

test('中文按字拆分并准确标记增删', () => {
  const result = diffLines('今天天气很好\n版本：红色', '今天天气不错\n版本：蓝色')
  assert.equal(result.rows[0].type, 'modified')
  const rightKinds = result.rows[0].rightSegments.filter(segment => segment.type === 'added').map(segment => segment.text)
  assert.deepEqual(result.rows[0].leftSegments, [
    { type: 'equal', text: '今天天气' },
    { type: 'removed', text: '很好' }
  ])
  assert.deepEqual(rightKinds, ['不错'])
  assert.equal(result.rows[0].rightSegments.map(segment => segment.text).join(''), '今天天气不错')
  assert.equal(result.rows[1].leftSegments.filter(segment => segment.type === 'removed').map(segment => segment.text).join(''), '红')
  assert.equal(result.rows[1].rightSegments.filter(segment => segment.type === 'added').map(segment => segment.text).join(''), '蓝')
})

test('emoji 与组合字符不会被拆成半个代理对', () => {
  const family = '👨‍👩‍👧‍👦'
  const tokens = tokenizeLine(`A${family}B`)
  assert.ok(tokens.some(token => token.text === family))
  for (const token of tokens) {
    assert.equal(token.text.isWellFormed(), true)
  }
  const result = diffLines(`1 😀 2 ${family}`, `1 😎 2 ${family} ✅`)
  assert.equal(result.rows[0].type, 'modified')
  assert.deepEqual(result.rows[0].leftSegments, [
    { type: 'equal', text: '1 ' },
    { type: 'removed', text: '😀' },
    { type: 'equal', text: ` 2 ${family}` }
  ])
  assert.deepEqual(result.rows[0].rightSegments, [
    { type: 'equal', text: '1 ' },
    { type: 'added', text: '😎' },
    { type: 'equal', text: ` 2 ${family}` },
    { type: 'added', text: ' ✅' }
  ])
})

test('新增、删除、修改混合时统计与差异块编号正确', () => {
  const left = 'alpha\nbeta\ngamma\ndelta\nepsilon'
  const right = 'alpha\nbeta changed\ngamma\nepsilon\nzeta'
  const result = diffLines(left, right)
  assert.deepEqual(result.rows.map(row => row.type), [
    'equal', 'modified', 'equal', 'removed', 'equal', 'added'
  ])
  assert.deepEqual(result.rows.map(row => row.hunk), [null, 0, null, 1, null, 2])
  assert.deepEqual(result.stats, { added: 1, removed: 1, modified: 1, unchanged: 3, hunks: 3 })
  assert.deepEqual(reconstruct(result), {
    left: left.split('\n'),
    right: right.split('\n')
  })
  assertStatsMatch(result)
})

test('一个变更块中左右行数不同时，多出的行标记为新增或删除', () => {
  const left = 'same\nold one\nold two\nold three\nsame 2'
  const right = 'same\nnew one\nsame 2'
  const result = diffLines(left, right)
  assert.deepEqual(result.rows.map(row => row.type), [
    'equal', 'modified', 'removed', 'removed', 'equal'
  ])
  assert.deepEqual(result.stats, { added: 0, removed: 2, modified: 1, unchanged: 2, hunks: 1 })
  assert.deepEqual(reconstruct(result), {
    left: left.split('\n'),
    right: right.split('\n')
  })

  const reverse = diffLines(right, left)
  assert.deepEqual(reverse.rows.map(row => row.type), [
    'equal', 'modified', 'added', 'added', 'equal'
  ])
  assert.deepEqual(reverse.stats, { added: 2, removed: 0, modified: 1, unchanged: 2, hunks: 1 })
})

test('一侧为空时全部为新增或删除', () => {
  const added = diffLines('', 'one\ntwo\nthree')
  assert.deepEqual(added.rows.map(row => row.type), ['added', 'added', 'added'])
  assert.deepEqual(added.stats, { added: 3, removed: 0, modified: 0, unchanged: 0, hunks: 1 })
  assert.deepEqual(added.rows.map(row => row.hunk), [0, 0, 0])

  const removed = diffLines('one\ntwo', '')
  assert.deepEqual(removed.rows.map(row => row.type), ['removed', 'removed'])
  assert.deepEqual(removed.stats, { added: 0, removed: 2, modified: 0, unchanged: 0, hunks: 1 })
})

test('忽略大小写选项同时作用于行级与行内比较', () => {
  const exact = diffLines('Hello World\nOnly Case', 'hello world\nonly case')
  assert.deepEqual(exact.stats, { added: 0, removed: 0, modified: 2, unchanged: 0, hunks: 1 })

  const ignored = diffLines('Hello World\nOnly Case', 'hello world\nonly case', { ignoreCase: true })
  assert.deepEqual(ignored.stats, { added: 0, removed: 0, modified: 0, unchanged: 2, hunks: 0 })
  assert.deepEqual(ignored.rows.map(row => row.type), ['equal', 'equal'])

  const mixed = diffLines('Hello World', 'hello There', { ignoreCase: true })
  assert.deepEqual(mixed.rows[0].leftSegments, [
    { type: 'equal', text: 'Hello ' },
    { type: 'removed', text: 'World' }
  ])
  assert.deepEqual(mixed.rows[0].rightSegments, [
    { type: 'equal', text: 'hello ' },
    { type: 'added', text: 'There' }
  ])
})

test('忽略空白选项同时作用于行级与行内比较', () => {
  const exact = diffLines('  a  b  \nnext', 'a b\nnext')
  assert.equal(exact.rows[0].type, 'modified')
  assert.ok(exact.rows[0].leftSegments.some(segment => segment.type === 'removed'))
  assert.ok(exact.rows[0].rightSegments.some(segment => segment.type === 'added'))

  const ignored = diffLines('  a  b  \nnext', 'a b\nnext', { ignoreWhitespace: true })
  assert.deepEqual(ignored.rows.map(row => row.type), ['equal', 'equal'])
  assert.deepEqual(ignored.stats, { added: 0, removed: 0, modified: 0, unchanged: 2, hunks: 0 })

  const mixed = diffLines('a  b  c', 'a b d', { ignoreWhitespace: true })
  assert.equal(mixed.rows[0].type, 'modified')
  assert.deepEqual(mixed.rows[0].leftSegments, [
    { type: 'equal', text: 'a  b  ' },
    { type: 'removed', text: 'c' }
  ])
  assert.deepEqual(mixed.rows[0].rightSegments, [
    { type: 'equal', text: 'a b ' },
    { type: 'added', text: 'd' }
  ])
})

test('同时忽略空白与大小写', () => {
  const options = { ignoreWhitespace: true, ignoreCase: true }
  assert.equal(diffLines('  Hello   World ', 'hello world', options).stats.hunks, 0)
  const mixed = diffLines('  Hello   World', 'hello there', options)
  assert.equal(mixed.rows[0].type, 'modified')
  assert.equal(mixed.rows[0].leftSegments.filter(segment => segment.type === 'removed').map(segment => segment.text).join(''), 'World')
  assert.equal(mixed.rows[0].rightSegments.filter(segment => segment.type === 'added').map(segment => segment.text).join(''), 'there')
})

test('连续空白与制表符参与精确比较时会标记差异', () => {
  const result = diffLines('a\tb', 'a b')
  assert.equal(result.rows[0].type, 'modified')
  assert.deepEqual(result.rows[0].leftSegments, [
    { type: 'equal', text: 'a' },
    { type: 'removed', text: '\t' },
    { type: 'equal', text: 'b' }
  ])
  assert.deepEqual(result.rows[0].rightSegments, [
    { type: 'equal', text: 'a' },
    { type: 'added', text: ' ' },
    { type: 'equal', text: 'b' }
  ])
})

test('仅空白变化的行在开启忽略空白后不产生行内标记', () => {
  const result = diffLines('hello world', 'hello  world', { ignoreWhitespace: true })
  assert.equal(result.rows[0].type, 'equal')
  assert.equal(result.stats.hunks, 0)
})

test('diffSequence 在小规模随机输入上给出最短编辑脚本', () => {
  let seed = 0x12345678
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 0x100000000
  }
  const alphabet = ['A', 'B', 'C']
  for (let round = 0; round < 400; round += 1) {
    const a = Array.from({ length: Math.floor(random() * 9) }, () => alphabet[Math.floor(random() * alphabet.length)])
    const b = Array.from({ length: Math.floor(random() * 9) }, () => alphabet[Math.floor(random() * alphabet.length)])
    const ops = diffSequence(a, b, (x, y) => x === y, 100)
    const edits = validateOps(a, b, ops)
    assert.equal(edits, minimalEdits(a, b), `第 ${round} 轮不是最短编辑脚本：${a.join('')} -> ${b.join('')}`)
  }
})

test('diffSequence 在超过编辑距离上限时降级为整段替换且仍保持索引完整', () => {
  const a = ['x', 'A', 'B', 'C', 'D', 'y']
  const b = ['x', 'W', 'X', 'Y', 'Z', 'y']
  const ops = diffSequence(a, b, (left, right) => left === right, 0)
  validateOps(a, b, ops)
  assert.deepEqual(ops.map(op => op.type), ['equal', 'delete', 'delete', 'delete', 'delete', 'insert', 'insert', 'insert', 'insert', 'equal'])

  const result = diffLines(a.join('\n'), b.join('\n'), { maxLineEdits: 0, maxInlineEdits: 0 })
  assert.deepEqual(result.rows.map(row => row.type), ['equal', 'modified', 'modified', 'modified', 'modified', 'equal'])
  assert.deepEqual(result.stats, { added: 0, removed: 0, modified: 4, unchanged: 2, hunks: 1 })
  assert.deepEqual(reconstruct(result), { left: a, right: b })
  for (const row of result.rows.slice(1, 5)) {
    assert.equal(row.leftSegments.some(segment => segment.type === 'equal' && segment.text === a[row.left.number - 1]), false)
  }
})

test('随机行组合的结果始终可还原原文，行号与统计自洽', () => {
  let seed = 0x9e3779b9
  const random = () => {
    seed = (seed * 1103515245 + 12345) >>> 0
    return seed / 0x100000000
  }
  const pool = ['alpha', 'beta', 'gamma', '中文行', '', 'x  y', 'same', '😀 line']
  for (let round = 0; round < 150; round += 1) {
    const make = () => Array.from(
      { length: Math.floor(random() * 14) },
      () => pool[Math.floor(random() * pool.length)]
    )
    const leftLines = make()
    const rightLines = make()
    const result = diffLines(leftLines.join('\n'), rightLines.join('\n'))
    assert.deepEqual(reconstruct(result), {
      left: splitLines(leftLines.join('\n')),
      right: splitLines(rightLines.join('\n'))
    })
    assertStatsMatch(result)
    for (const side of ['left', 'right']) {
      const numbers = result.rows.filter(row => row[side]).map(row => row[side].number)
      assert.deepEqual(numbers, numbers.map((_, index) => index + 1))
    }
  }
})

test('较大的文本仍能完成比较，全量替换时有界退化', () => {
  const base = Array.from({ length: 3000 }, (_, index) => `line ${index + 1}: value = ${index * 2}`)
  const changed = base.slice()
  changed[10] = 'line 11: value = changed'
  changed.splice(1500, 0, 'inserted line')
  changed.pop()
  const result = diffLines(base.join('\n'), changed.join('\n'))
  assert.equal(result.stats.modified, 1)
  assert.equal(result.stats.added, 1)
  assert.equal(result.stats.removed, 1)
  assert.equal(result.stats.unchanged, 2998)
  assert.equal(result.stats.hunks, 3)
  assert.deepEqual(reconstruct(result), { left: base, right: changed })

  const bigLeft = Array.from({ length: 2400 }, (_, index) => `left ${index}`)
  const bigRight = Array.from({ length: 2400 }, (_, index) => `right ${index}`)
  const fallback = diffLines(bigLeft.join('\n'), bigRight.join('\n'))
  assert.equal(fallback.rows.length, 2400)
  assert.equal(fallback.stats.modified, 2400)
  assert.equal(fallback.stats.hunks, 1)
  assert.deepEqual(reconstruct(fallback), { left: bigLeft, right: bigRight })
})
