(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) {
    module.exports = api
  }
  if (root) {
    root.TextDiff = api
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict'

  const MAX_LINE_EDITS = 2000
  const MAX_INLINE_EDITS = 600
  const SPACE_RE = /\s/u
  const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
  const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}_]/u

  let graphemeSegmenter = null
  let graphemeSegmenterChecked = false

  function getSegmenter() {
    if (graphemeSegmenterChecked) {
      return graphemeSegmenter
    }
    graphemeSegmenterChecked = true
    try {
      if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
        graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      }
    } catch (e) {
      graphemeSegmenter = null
    }
    return graphemeSegmenter
  }

  function splitGraphemes(text) {
    const segmenter = getSegmenter()
    if (segmenter) {
      return Array.from(segmenter.segment(text), item => item.segment)
    }
    return Array.from(text)
  }

  /**
   * 将文本拆成行。统一把 CRLF / CR 视为 LF；空字符串表示 0 行。
   */
  function splitLines(text) {
    const source = text == null ? '' : String(text)
    if (!source) {
      return []
    }
    return source.replace(/\r\n?/g, '\n').split('\n')
  }

  /**
   * 行内比较使用的词元：拉丁词 / 数字连成一段，中日韩文字按字拆分，
   * 空白字符合并，标点与 emoji 按字素（grapheme）拆分。
   */
  function tokenizeLine(line) {
    const tokens = []
    let buffer = ''
    let bufferKind = ''

    const flush = () => {
      if (buffer) {
        tokens.push({ text: buffer, kind: bufferKind })
        buffer = ''
        bufferKind = ''
      }
    }

    for (const grapheme of splitGraphemes(String(line))) {
      let kind = 'other'
      if (SPACE_RE.test(grapheme)) {
        kind = 'space'
      } else if (CJK_RE.test(grapheme)) {
        kind = 'cjk'
      } else if (WORD_CHAR_RE.test(grapheme)) {
        kind = 'word'
      }

      if (kind === 'space' || kind === 'word') {
        if (bufferKind === kind) {
          buffer += grapheme
        } else {
          flush()
          buffer = grapheme
          bufferKind = kind
        }
      } else {
        flush()
        tokens.push({ text: grapheme, kind })
      }
    }
    flush()
    return tokens
  }

  /**
   * Myers O(ND) 最短编辑脚本。超过 maxD 时返回 null，由上层采用整段替换的兜底方案。
   * 返回的操作使用相对索引，顺序与原文一致。
   */
  function myersCore(a, b, equal, maxD) {
    const n = a.length
    const m = b.length
    if (n === 0) {
      return Array.from({ length: m }, (_, index) => ({ type: 'insert', b: index }))
    }
    if (m === 0) {
      return Array.from({ length: n }, (_, index) => ({ type: 'delete', a: index }))
    }

    const fullDistance = n + m
    const limit = Math.min(Math.max(0, Math.floor(maxD)), fullDistance)
    const offset = limit + 1
    const v = new Int32Array(limit * 2 + 3)
    const trace = []
    let found = -1

    outer: for (let d = 0; d <= limit; d++) {
      // 保存进入本轮前的 V（k 范围 -(d+1) .. d+1），用于回溯
      trace.push(v.slice(offset - d - 1, offset + d + 2))
      for (let k = -d; k <= d; k += 2) {
        const index = offset + k
        let x
        if (k === -d || (k !== d && v[index - 1] < v[index + 1])) {
          x = v[index + 1]
        } else {
          x = v[index - 1] + 1
        }
        let y = x - k
        while (x < n && y < m && equal(a[x], b[y])) {
          x += 1
          y += 1
        }
        v[index] = x
        if (x >= n && y >= m) {
          found = d
          break outer
        }
      }
    }

    if (found < 0) {
      return null
    }

    const ops = []
    let x = n
    let y = m
    for (let d = found; d > 0; d -= 1) {
      const snapshot = trace[d]
      const get = k => snapshot[k + d + 1]
      const k = x - y
      let prevK
      if (k === -d || (k !== d && get(k - 1) < get(k + 1))) {
        prevK = k + 1
      } else {
        prevK = k - 1
      }
      const prevX = get(prevK)
      const prevY = prevX - prevK
      while (x > prevX && y > prevY) {
        x -= 1
        y -= 1
        ops.push({ type: 'equal', a: x, b: y })
      }
      if (x === prevX) {
        y = prevY
        ops.push({ type: 'insert', b: y })
      } else {
        x = prevX
        ops.push({ type: 'delete', a: x })
      }
    }
    while (x > 0 && y > 0) {
      x -= 1
      y -= 1
      ops.push({ type: 'equal', a: x, b: y })
    }
    while (x > 0) {
      x -= 1
      ops.push({ type: 'delete', a: x })
    }
    while (y > 0) {
      y -= 1
      ops.push({ type: 'insert', b: y })
    }
    ops.reverse()
    return ops
  }

  /**
   * 比较两个数组。先裁掉公共前后缀，再对中间区域执行 Myers；
   * 编辑距离过大时退化为“整段删除 + 整段插入”，保证有界耗时。
   */
  function diffSequence(a, b, equal, maxD) {
    const n = a.length
    const m = b.length
    let prefix = 0
    while (prefix < n && prefix < m && equal(a[prefix], b[prefix])) {
      prefix += 1
    }
    let suffix = 0
    while (
      suffix < n - prefix &&
      suffix < m - prefix &&
      equal(a[n - 1 - suffix], b[m - 1 - suffix])
    ) {
      suffix += 1
    }

    const ops = []
    for (let i = 0; i < prefix; i += 1) {
      ops.push({ type: 'equal', a: i, b: i })
    }

    const middleA = a.slice(prefix, n - suffix)
    const middleB = b.slice(prefix, m - suffix)
    let middleOps = null
    if (middleA.length === 0) {
      middleOps = middleB.map((_, index) => ({ type: 'insert', b: index }))
    } else if (middleB.length === 0) {
      middleOps = middleA.map((_, index) => ({ type: 'delete', a: index }))
    } else {
      middleOps = myersCore(middleA, middleB, equal, maxD)
      if (!middleOps) {
        middleOps = []
        for (let i = 0; i < middleA.length; i += 1) {
          middleOps.push({ type: 'delete', a: i })
        }
        for (let j = 0; j < middleB.length; j += 1) {
          middleOps.push({ type: 'insert', b: j })
        }
      }
    }

    for (const op of middleOps) {
      if (op.type === 'equal') {
        ops.push({ type: 'equal', a: prefix + op.a, b: prefix + op.b })
      } else if (op.type === 'delete') {
        ops.push({ type: 'delete', a: prefix + op.a })
      } else {
        ops.push({ type: 'insert', b: prefix + op.b })
      }
    }
    for (let s = 0; s < suffix; s += 1) {
      ops.push({ type: 'equal', a: n - suffix + s, b: m - suffix + s })
    }
    return ops
  }

  function normalizeLine(line, options) {
    let value = line
    if (options.ignoreWhitespace) {
      value = value.replace(/\s+/gu, ' ').trim()
    }
    if (options.ignoreCase) {
      value = value.toLowerCase()
    }
    return value
  }

  function mergeSegments(tokens, states) {
    const segments = []
    for (let i = 0; i < tokens.length; i += 1) {
      const type = states[i]
      const last = segments[segments.length - 1]
      if (last && last.type === type) {
        last.text += tokens[i].text
      } else {
        segments.push({ type, text: tokens[i].text })
      }
    }
    return segments
  }

  /**
   * 比较一对需要修改的行，返回左右两侧的着色片段。
   * 忽略空白 / 大小写时，仅对实际参与比较的词元着色，被忽略的差异保持普通样式。
   */
  function diffInline(leftText, rightText, options, maxEdits) {
    const leftTokens = tokenizeLine(leftText)
    const rightTokens = tokenizeLine(rightText)
    const leftActive = []
    const rightActive = []

    const buildActive = (tokens, active) => {
      for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i]
        if (options.ignoreWhitespace && token.kind === 'space') {
          continue
        }
        const key = options.ignoreCase ? token.text.toLowerCase() : token.text
        active.push({ key, origin: i })
      }
    }
    buildActive(leftTokens, leftActive)
    buildActive(rightTokens, rightActive)

    const leftStates = leftTokens.map(() => 'equal')
    const rightStates = rightTokens.map(() => 'equal')
    const ops = diffSequence(leftActive, rightActive, (a, b) => a.key === b.key, maxEdits)

    for (const op of ops) {
      if (op.type === 'delete') {
        leftStates[leftActive[op.a].origin] = 'removed'
      } else if (op.type === 'insert') {
        rightStates[rightActive[op.b].origin] = 'added'
      }
    }

    return {
      left: mergeSegments(leftTokens, leftStates),
      right: mergeSegments(rightTokens, rightStates)
    }
  }

  /**
   * 比较两段文本。
   *
   * 返回：
   *   rows: 对齐后的行，type 为 equal / added / removed / modified；
   *         modified 行附带 leftSegments / rightSegments 供行内高亮；
   *         hunk 为差异块序号（从 0 开始），equal 行为 null。
   *   stats: { added, removed, modified, unchanged, hunks }
   */
  function diffLines(leftText, rightText, options) {
    const settings = options && typeof options === 'object' ? options : {}
    const config = {
      ignoreWhitespace: Boolean(settings.ignoreWhitespace),
      ignoreCase: Boolean(settings.ignoreCase)
    }
    const maxLineEdits = Number.isFinite(Number(settings.maxLineEdits))
      ? Math.max(0, Number(settings.maxLineEdits))
      : MAX_LINE_EDITS
    const maxInlineEdits = Number.isFinite(Number(settings.maxInlineEdits))
      ? Math.max(0, Number(settings.maxInlineEdits))
      : MAX_INLINE_EDITS

    const leftLines = splitLines(leftText)
    const rightLines = splitLines(rightText)
    const leftKeys = leftLines.map(line => normalizeLine(line, config))
    const rightKeys = rightLines.map(line => normalizeLine(line, config))
    const ops = diffSequence(leftKeys, rightKeys, (a, b) => a === b, maxLineEdits)

    const rows = []
    const stats = { added: 0, removed: 0, modified: 0, unchanged: 0, hunks: 0 }
    const makeLine = (index, lines) => ({ number: index + 1, text: lines[index] })
    let index = 0

    while (index < ops.length) {
      const op = ops[index]
      if (op.type === 'equal') {
        rows.push({
          type: 'equal',
          left: makeLine(op.a, leftLines),
          right: makeLine(op.b, rightLines),
          hunk: null
        })
        stats.unchanged += 1
        index += 1
        continue
      }

      const removed = []
      const added = []
      while (index < ops.length && ops[index].type !== 'equal') {
        if (ops[index].type === 'delete') {
          removed.push(ops[index].a)
        } else {
          added.push(ops[index].b)
        }
        index += 1
      }

      const hunk = stats.hunks
      stats.hunks += 1
      const rowCount = Math.max(removed.length, added.length)
      for (let k = 0; k < rowCount; k += 1) {
        const hasLeft = k < removed.length
        const hasRight = k < added.length
        if (hasLeft && hasRight) {
          const left = makeLine(removed[k], leftLines)
          const right = makeLine(added[k], rightLines)
          const inline = diffInline(left.text, right.text, config, maxInlineEdits)
          rows.push({
            type: 'modified',
            left,
            right,
            leftSegments: inline.left,
            rightSegments: inline.right,
            hunk
          })
          stats.modified += 1
        } else if (hasLeft) {
          rows.push({ type: 'removed', left: makeLine(removed[k], leftLines), right: null, hunk })
          stats.removed += 1
        } else {
          rows.push({ type: 'added', left: null, right: makeLine(added[k], rightLines), hunk })
          stats.added += 1
        }
      }
    }

    return { rows, stats }
  }

  return {
    diffLines,
    diffSequence,
    splitLines,
    tokenizeLine
  }
})
