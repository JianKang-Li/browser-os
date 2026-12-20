/* 文件管理器使用的本地存储统计与文件展示辅助函数（浏览器 / Node 通用） */
(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) {
    module.exports = api
  }
  if (root) {
    root.StorageUtils = api
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict'

  // 文件管理器中可用的文件存储位置：记事本/代码运行器共用文件库，系统设置文件映射设置键
  const FILE_LOCATIONS = [
    { id: 'files', key: 'webos:files', label: '文件库', description: '记事本、代码运行器保存的文件' },
    { id: 'settings', key: 'webos:settings', label: '系统设置', description: '设置 App 与「设置.json」' }
  ]

  const TYPE_LABELS = {
    txt: '文本文件',
    md: 'Markdown 文档',
    log: '日志文件',
    csv: 'CSV 表格',
    ini: '配置文件',
    json: 'JSON 文件',
    js: 'JavaScript 文件',
    mjs: 'JavaScript 模块',
    ts: 'TypeScript 文件',
    html: 'HTML 文件',
    htm: 'HTML 文件',
    css: 'CSS 样式表',
    xml: 'XML 文件',
    yml: 'YAML 文件',
    yaml: 'YAML 文件',
    py: 'Python 文件',
    sh: 'Shell 脚本',
    bat: '批处理脚本',
    sql: 'SQL 脚本',
    svg: 'SVG 图像'
  }

  const TYPE_KINDS = {
    txt: 'text',
    md: 'text',
    log: 'text',
    csv: 'text',
    ini: 'text',
    yml: 'text',
    yaml: 'text',
    json: 'code',
    js: 'code',
    mjs: 'code',
    ts: 'code',
    html: 'code',
    htm: 'code',
    css: 'code',
    xml: 'code',
    py: 'code',
    sh: 'code',
    bat: 'code',
    sql: 'code',
    svg: 'code'
  }

  const MIME_TYPES = {
    txt: 'text/plain;charset=utf-8',
    md: 'text/markdown;charset=utf-8',
    json: 'application/json;charset=utf-8',
    js: 'text/javascript;charset=utf-8',
    mjs: 'text/javascript;charset=utf-8',
    html: 'text/html;charset=utf-8',
    htm: 'text/html;charset=utf-8',
    css: 'text/css;charset=utf-8',
    csv: 'text/csv;charset=utf-8',
    xml: 'application/xml;charset=utf-8',
    svg: 'image/svg+xml'
  }

  function locationOf(key) {
    const name = String(key == null ? '' : key)
    for (const location of FILE_LOCATIONS) {
      if (location.key === name) {
        return location.id
      }
    }
    return null
  }

  // localStorage 以 UTF-16 保存键与值，每个码元占 2 字节
  function entryBytes(key, value) {
    return (String(key).length + String(value == null ? '' : value).length) * 2
  }

  // 只统计文件实际所在的两个存储位置，草稿、备份、任务栏设置等其它键不计入
  function summarizeLocations(entries) {
    const values = new Map()
    for (const entry of entries || []) {
      if (!entry || typeof entry.key !== 'string') {
        continue
      }
      values.set(entry.key, entry.value)
    }
    let totalBytes = 0
    const locations = FILE_LOCATIONS.map(definition => {
      const present = values.has(definition.key)
      const bytes = present ? entryBytes(definition.key, values.get(definition.key)) : 0
      totalBytes += bytes
      return { ...definition, present, bytes }
    })
    return {
      totalBytes,
      locations
    }
  }

  function formatBytes(bytes) {
    const value = Number(bytes)
    if (!Number.isFinite(value) || value < 0) {
      return '—'
    }
    if (value < 1024) {
      return `${Math.round(value)} B`
    }
    const units = ['KB', 'MB', 'GB', 'TB']
    let size = value
    let index = -1
    while (size >= 1024 && index < units.length - 1) {
      size /= 1024
      index += 1
    }
    const digits = size < 10 ? 2 : size < 100 ? 1 : 0
    return `${size.toFixed(digits)} ${units[index]}`
  }

  function utf8Bytes(text) {
    const value = String(text == null ? '' : text)
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(value).length
    }
    return unescape(encodeURIComponent(value)).length
  }

  function storageFromEstimate(estimate) {
    const source = estimate && typeof estimate === 'object' ? estimate : {}
    const usage = Number.isFinite(source.usage) ? Math.max(0, source.usage) : NaN
    const quota = Number.isFinite(source.quota) ? Math.max(0, source.quota) : NaN
    if (!Number.isFinite(usage) || !Number.isFinite(quota) || quota <= 0) {
      return { supported: false, usage: 0, quota: 0, remaining: 0, ratio: 0 }
    }
    return {
      supported: true,
      usage,
      quota,
      remaining: Math.max(0, quota - usage),
      ratio: Math.min(1, Math.max(0, usage / quota))
    }
  }

  function extensionOf(name) {
    const base = String(name == null ? '' : name)
    const dot = base.lastIndexOf('.')
    return dot > 0 ? base.slice(dot + 1).toLowerCase() : ''
  }

  function fileTypeInfo(file) {
    if (file && file.system) {
      return { label: '系统设置', kind: 'settings', mime: 'application/json;charset=utf-8', extension: 'json' }
    }
    const extension = extensionOf(file && file.name)
    return {
      label: TYPE_LABELS[extension] || (extension ? `${extension.toUpperCase()} 文件` : '文件'),
      kind: TYPE_KINDS[extension] || 'file',
      mime: MIME_TYPES[extension] || 'text/plain;charset=utf-8',
      extension
    }
  }

  function pad2(value) {
    return String(value).padStart(2, '0')
  }

  function formatDateTime(timestamp) {
    const value = Number(timestamp)
    if (!Number.isFinite(value) || value <= 0) {
      return '—'
    }
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
      return '—'
    }
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  }

  return {
    FILE_LOCATIONS,
    locationOf,
    entryBytes,
    summarizeLocations,
    formatBytes,
    utf8Bytes,
    storageFromEstimate,
    extensionOf,
    fileTypeInfo,
    formatDateTime
  }
})
