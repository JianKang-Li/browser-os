'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const utils = require('./storage-utils.js')

test('只识别文件所在的存储位置', () => {
  assert.equal(utils.locationOf('webos:files'), 'files')
  assert.equal(utils.locationOf('webos:settings'), 'settings')
  // 元数据、草稿、备份、任务栏与其它站点数据都不属于文件存储位置
  for (const key of ['webos:settings:meta', 'webos:backup:1700000000000', 'webos:notepad:notepad-1:draft', 'webos:taskbar:pinned', 'other-app-key', '', null]) {
    assert.equal(utils.locationOf(key), null)
  }
})

test('按 UTF-16 字节统计存储位置大小', () => {
  // '设置' 2 个码元，键 'webos:settings' 14 个码元 → (14 + 2) * 2 = 32 字节
  assert.equal(utils.entryBytes('webos:settings', '设置'), 32)
  const summary = utils.summarizeLocations([
    { key: 'webos:settings', value: '{"a":1}' },
    { key: 'webos:files', value: '[{"name":"笔记.txt"}]' },
    { key: 'webos:backup:1', value: '{}' },
    { key: 'webos:notepad:n-1:draft', value: 'hello' },
    { key: 'theme', value: 'dark' }
  ])
  assert.equal(summary.locations.length, 2)
  const byId = Object.fromEntries(summary.locations.map(item => [item.id, item]))
  assert.equal(byId.files.key, 'webos:files')
  assert.equal(byId.files.present, true)
  assert.equal(byId.files.bytes, ('webos:files'.length + '[{"name":"笔记.txt"}]'.length) * 2)
  assert.equal(byId.settings.key, 'webos:settings')
  assert.equal(byId.settings.present, true)
  assert.equal(byId.settings.bytes, ('webos:settings'.length + '{"a":1}'.length) * 2)
  // 草稿、备份、任务栏、元数据与其它站点数据不计入文件存储占用
  assert.equal(summary.totalBytes, byId.files.bytes + byId.settings.bytes)
  assert.equal(summary.totalBytes, ('webos:files'.length + '[{"name":"笔记.txt"}]'.length + 'webos:settings'.length + '{"a":1}'.length) * 2)
})

test('存储位置统计忽略非法条目并支持空输入', () => {
  const empty = utils.summarizeLocations(null)
  assert.equal(empty.totalBytes, 0)
  assert.equal(empty.locations.length, 2)
  assert.ok(empty.locations.every(item => item.present === false && item.bytes === 0))
  const summary = utils.summarizeLocations([null, {}, { key: 1, value: 'x' }, { key: 'webos:files', value: null }])
  const files = summary.locations.find(item => item.id === 'files')
  assert.equal(files.present, true)
  assert.equal(files.bytes, 'webos:files'.length * 2)
  // 只设置系统设置文件时，文件库位置显示为未创建（0 B）
  const onlySettings = utils.summarizeLocations([{ key: 'webos:settings', value: '{}' }, { key: 'webos:settings:meta', value: '{}' }])
  assert.equal(onlySettings.locations.find(item => item.id === 'files').present, false)
  assert.equal(onlySettings.locations.find(item => item.id === 'files').bytes, 0)
  assert.equal(onlySettings.totalBytes, ('webos:settings'.length + 2) * 2)
  // 重复键以最后一条为准，与 localStorage 行为一致
  const duplicated = utils.summarizeLocations([{ key: 'webos:files', value: '[]' }, { key: 'webos:files', value: '[1]' }])
  assert.equal(duplicated.locations.find(item => item.id === 'files').bytes, ('webos:files'.length + 3) * 2)
})

test('字节格式化边界', () => {
  assert.equal(utils.formatBytes(0), '0 B')
  assert.equal(utils.formatBytes(1023), '1023 B')
  assert.equal(utils.formatBytes(1024), '1.00 KB')
  assert.equal(utils.formatBytes(1536), '1.50 KB')
  assert.equal(utils.formatBytes(10 * 1024), '10.0 KB')
  assert.equal(utils.formatBytes(1024 * 1024), '1.00 MB')
  assert.equal(utils.formatBytes(1024 * 1024 * 1024), '1.00 GB')
  assert.equal(utils.formatBytes(1024 * 1024 * 1024 * 1024), '1.00 TB')
  assert.equal(utils.formatBytes(-1), '—')
  assert.equal(utils.formatBytes(NaN), '—')
  assert.equal(utils.formatBytes(Infinity), '—')
})

test('UTF-8 内容字节数', () => {
  assert.equal(utils.utf8Bytes('abc'), 3)
  assert.equal(utils.utf8Bytes('中文'), 6)
  assert.equal(utils.utf8Bytes(''), 0)
})

test('根据 Storage API 估算结果计算剩余空间', () => {
  const info = utils.storageFromEstimate({ usage: 250, quota: 1000 })
  assert.deepEqual(info, { supported: true, usage: 250, quota: 1000, remaining: 750, ratio: 0.25 })
  assert.equal(utils.storageFromEstimate({ usage: 0, quota: 1024 }).remaining, 1024)
  // usage 超过 quota 时剩余归零，比例封顶
  const full = utils.storageFromEstimate({ usage: 1200, quota: 1000 })
  assert.equal(full.remaining, 0)
  assert.equal(full.ratio, 1)
  // 缺失、异常或零配额均视为不支持
  for (const bad of [null, undefined, {}, { usage: 1, quota: 0 }, { usage: NaN, quota: 100 }, { usage: 1, quota: Infinity }]) {
    const result = utils.storageFromEstimate(bad)
    assert.equal(result.supported, false)
    assert.equal(result.remaining, 0)
    assert.equal(result.ratio, 0)
  }
  // 负 usage 归零
  assert.equal(utils.storageFromEstimate({ usage: -10, quota: 100 }).usage, 0)
})

test('文件类型、图标类别与 MIME', () => {
  const system = utils.fileTypeInfo({ name: '设置.json', system: true })
  assert.equal(system.label, '系统设置')
  assert.equal(system.kind, 'settings')
  assert.match(system.mime, /application\/json/)

  assert.equal(utils.fileTypeInfo({ name: 'readme.txt' }).label, '文本文件')
  assert.equal(utils.fileTypeInfo({ name: 'app.js' }).kind, 'code')
  assert.equal(utils.fileTypeInfo({ name: 'DATA.JSON' }).label, 'JSON 文件')
  assert.equal(utils.fileTypeInfo({ name: 'notes.md' }).kind, 'text')
  assert.equal(utils.fileTypeInfo({ name: 'image.png' }).label, 'PNG 文件')
  assert.equal(utils.fileTypeInfo({ name: 'image.png' }).kind, 'file')
  assert.equal(utils.fileTypeInfo({ name: 'Makefile' }).label, '文件')
  assert.equal(utils.fileTypeInfo({ name: 'data.csv' }).mime, 'text/csv;charset=utf-8')
  assert.equal(utils.extensionOf('archive.tar.gz'), 'gz')
  assert.equal(utils.extensionOf('.env'), '')
})

test('时间展示', () => {
  const stamp = new Date(2026, 0, 2, 3, 4, 5).getTime()
  assert.equal(utils.formatDateTime(stamp), '2026-01-02 03:04')
  assert.equal(utils.formatDateTime(0), '—')
  assert.equal(utils.formatDateTime(-5), '—')
  assert.equal(utils.formatDateTime(undefined), '—')
})
