(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) {
    module.exports = api
  }
  if (root) {
    root.TextTools = api
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict'

  const LINE_BREAK_RE = /\r\n|\r|\n/
  const LINE_BREAKS_RE = /\r\n|\r|\n/g
  const INDENTS = {
    '2': '  ',
    '4': '    ',
    tab: '\t'
  }
  const sortCollator = new Intl.Collator('zh-CN', { numeric: true })

  const OPERATION_GROUPS = [
    {
      title: '大小写',
      items: [
        { id: 'uppercase', label: '转大写' },
        { id: 'lowercase', label: '转小写' },
        { id: 'invertCase', label: '反转大小写' }
      ]
    },
    {
      title: '行处理',
      items: [
        { id: 'sortAsc', label: '升序排序' },
        { id: 'sortDesc', label: '降序排序' },
        { id: 'dedupe', label: '去除重复行' },
        { id: 'dedupeSort', label: '去重并升序排序' },
        { id: 'reverseLines', label: '反转行序' },
        { id: 'trimLines', label: '去除每行首尾空白' },
        { id: 'removeEmptyLines', label: '去除空行' }
      ]
    },
    {
      title: '空白与换行',
      items: [
        { id: 'collapseSpaces', label: '合并连续空格/Tab' },
        { id: 'addIndent', label: '增加缩进', needsIndent: true },
        { id: 'removeIndent', label: '减少缩进', needsIndent: true },
        { id: 'toLF', label: '换行为 LF' },
        { id: 'toCRLF', label: '换行为 CRLF' }
      ]
    },
    {
      title: '转义',
      items: [
        { id: 'jsonEscape', label: 'JSON 转义' },
        { id: 'jsonUnescape', label: 'JSON 反转义' },
        { id: 'htmlEscape', label: 'HTML 转义' },
        { id: 'htmlUnescape', label: 'HTML 反转义' }
      ]
    }
  ]

  function splitLines(text) {
    return text.split(LINE_BREAK_RE)
  }

  function joinLines(lines) {
    return lines.join('\n')
  }

  function resolveIndent(indent) {
    return INDENTS[indent] || INDENTS['2']
  }

  function sortLines(lines, descending) {
    return lines.slice().sort((a, b) => {
      const result = sortCollator.compare(a, b)
      return descending ? -result : result
    })
  }

  function uniqueLines(lines) {
    const seen = new Set()
    const result = []
    for (const line of lines) {
      if (!seen.has(line)) {
        seen.add(line)
        result.push(line)
      }
    }
    return result
  }

  function addIndent(text, unit) {
    return joinLines(splitLines(text).map(line => (line === '' ? line : unit + line)))
  }

  function removeIndent(text, unit) {
    return joinLines(splitLines(text).map(line => {
      if (line.startsWith('\t')) {
        return line.slice(1)
      }
      if (unit !== '\t') {
        return line.replace(new RegExp(`^ {1,${unit.length}}`), '')
      }
      return line
    }))
  }

  function jsonEscape(text) {
    return JSON.stringify(text).slice(1, -1)
  }

  function jsonUnescape(text) {
    if (text === '') {
      return ''
    }
    const trimmed = text.trim()
    const source = trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2
      ? trimmed
      : `"${text}"`
    let parsed
    try {
      parsed = JSON.parse(source)
    } catch (e) {
      throw new Error('JSON 反转义失败：输入不是有效的 JSON 字符串转义内容')
    }
    if (typeof parsed !== 'string') {
      throw new Error('JSON 反转义失败：输入不是 JSON 字符串')
    }
    return parsed
  }

  const HTML_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0'
  }

  function htmlEscape(text) {
    return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  }

  function htmlUnescape(text) {
    return text.replace(/&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, entity) => {
      if (entity[0] === '#') {
        const isHex = entity[1] === 'x' || entity[1] === 'X'
        const code = parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10)
        if (!Number.isFinite(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
          return match
        }
        try {
          return String.fromCodePoint(code)
        } catch (e) {
          return match
        }
      }
      const name = entity.toLowerCase()
      return Object.prototype.hasOwnProperty.call(HTML_ENTITIES, name) ? HTML_ENTITIES[name] : match
    })
  }

  function transform(id, text, options) {
    const input = text == null ? '' : String(text)
    const unit = resolveIndent(options && options.indent)
    switch (id) {
      case 'uppercase':
        return input.toUpperCase()
      case 'lowercase':
        return input.toLowerCase()
      case 'invertCase':
        return input.replace(/[a-zA-Z]/g, c => (c >= 'a' && c <= 'z' ? c.toUpperCase() : c.toLowerCase()))
      case 'sortAsc':
        return joinLines(sortLines(splitLines(input), false))
      case 'sortDesc':
        return joinLines(sortLines(splitLines(input), true))
      case 'dedupe':
        return joinLines(uniqueLines(splitLines(input)))
      case 'dedupeSort':
        return joinLines(sortLines(uniqueLines(splitLines(input)), false))
      case 'reverseLines':
        return joinLines(splitLines(input).reverse())
      case 'trimLines':
        return joinLines(splitLines(input).map(line => line.trim()))
      case 'removeEmptyLines':
        return joinLines(splitLines(input).filter(line => line.trim() !== ''))
      case 'collapseSpaces':
        return input.replace(/[ \t]+/g, ' ')
      case 'addIndent':
        return addIndent(input, unit)
      case 'removeIndent':
        return removeIndent(input, unit)
      case 'toLF':
        return input.replace(LINE_BREAKS_RE, '\n')
      case 'toCRLF':
        return input.replace(LINE_BREAKS_RE, '\r\n')
      case 'jsonEscape':
        return jsonEscape(input)
      case 'jsonUnescape':
        return jsonUnescape(input)
      case 'htmlEscape':
        return htmlEscape(input)
      case 'htmlUnescape':
        return htmlUnescape(input)
      default:
        throw new Error(`未知操作：${id}`)
    }
  }

  function statistics(text) {
    const input = text == null ? '' : String(text)
    return {
      lines: input === '' ? 0 : splitLines(input).length,
      chars: Array.from(input).length,
      bytes: new TextEncoder().encode(input).length
    }
  }

  return {
    OPERATION_GROUPS,
    INDENTS,
    transform,
    statistics
  }
})
