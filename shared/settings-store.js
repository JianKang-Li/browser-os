/* WebOS 设置存储：集中维护默认值与归一化规则，并把 webos:settings 映射为可编辑的「设置.json」 */
(function () {
  'use strict'

  const KEY = 'webos:settings'
  const META_KEY = 'webos:settings:meta'
  const FILE_ID = 'webos:settings'
  const FILE_NAME = '设置.json'
  const MAX_SIZE = 1024 * 1024

  function defaults() {
    return {
      version: 1,
      background: {
        type: 'color',
        color: '#1e1e1e',
        gradient: { from: '#1e1e1e', to: '#2d2d2d', angle: 135 },
        url: '',
        fit: 'cover',
        repeat: false,
        overlay: 0.35,
        blur: 0
      },
      taskbar: { showLabels: true, align: 'left', clock24h: true }
    }
  }

  function normalize(raw) {
    const base = defaults()
    const source = raw && typeof raw === 'object' ? raw : {}
    const bg = source.background && typeof source.background === 'object' ? source.background : {}
    const gradient = bg.gradient && typeof bg.gradient === 'object' ? bg.gradient : {}
    const taskbar = source.taskbar && typeof source.taskbar === 'object' ? source.taskbar : {}
    return {
      version: 1,
      background: {
        type: ['color', 'gradient', 'image'].includes(bg.type) ? bg.type : base.background.type,
        color: typeof bg.color === 'string' ? bg.color : base.background.color,
        gradient: {
          from: typeof gradient.from === 'string' ? gradient.from : base.background.gradient.from,
          to: typeof gradient.to === 'string' ? gradient.to : base.background.gradient.to,
          angle: Number.isFinite(Number(gradient.angle)) ? clamp(Number(gradient.angle), 0, 360) : base.background.gradient.angle
        },
        url: normalizeHttpUrl(bg.url),
        fit: bg.fit === 'contain' ? 'contain' : 'cover',
        repeat: Boolean(bg.repeat),
        overlay: Number.isFinite(Number(bg.overlay)) ? clamp(Number(bg.overlay), 0, 0.8) : base.background.overlay,
        blur: Number.isFinite(Number(bg.blur)) ? clamp(Number(bg.blur), 0, 20) : base.background.blur
      },
      taskbar: {
        showLabels: taskbar.showLabels !== false,
        align: taskbar.align === 'center' ? 'center' : 'left',
        clock24h: taskbar.clock24h !== false
      }
    }
  }

  function load() {
    return normalize(parseJSON(loadLS(KEY), null))
  }

  function readMeta() {
    const meta = parseJSON(loadLS(META_KEY), null)
    if (!meta || typeof meta !== 'object') {
      return null
    }
    const createdAt = Number(meta.createdAt)
    const updatedAt = Number(meta.updatedAt)
    if (!Number.isFinite(createdAt) || createdAt <= 0 || !Number.isFinite(updatedAt) || updatedAt <= 0) {
      return null
    }
    return { createdAt, updatedAt }
  }

  function writeMeta(meta) {
    return saveLS(META_KEY, JSON.stringify(meta))
  }

  function recordUpdate(now) {
    const meta = readMeta()
    writeMeta({ createdAt: meta ? meta.createdAt : now, updatedAt: now })
  }

  function readContent() {
    const raw = loadLS(KEY)
    return raw === null ? JSON.stringify(normalize(null), null, 2) : raw
  }

  function ensure() {
    const raw = loadLS(KEY)
    const now = Date.now()
    if (raw === null) {
      return save(normalize(null)).ok
    }
    if (!readMeta()) {
      return writeMeta({ createdAt: now, updatedAt: now })
    }
    return true
  }

  function save(settings) {
    const normalized = normalize(settings)
    const content = JSON.stringify(normalized, null, 2)
    if (!saveLS(KEY, content)) {
      return { ok: false, error: '浏览器存储空间不足，设置保存失败' }
    }
    recordUpdate(Date.now())
    return { ok: true, settings: normalized, content }
  }

  function validateText(text) {
    if (typeof text !== 'string') {
      return { ok: false, error: '设置文件内容无效' }
    }
    if (text.length > MAX_SIZE) {
      return { ok: false, error: '设置文件超过 1MB，无法保存' }
    }
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch (e) {
      return { ok: false, error: `设置文件不是有效的 JSON：${e.message}` }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '设置文件必须是 JSON 对象' }
    }
    return { ok: true, settings: normalize(parsed) }
  }

  function saveText(text) {
    const checked = validateText(text)
    if (!checked.ok) {
      return checked
    }
    if (!saveLS(KEY, text)) {
      return { ok: false, error: '浏览器存储空间不足，设置保存失败' }
    }
    recordUpdate(Date.now())
    return { ok: true, settings: checked.settings }
  }

  function reset() {
    return save(normalize(null))
  }

  function file() {
    const meta = readMeta()
    const updatedAt = meta ? meta.updatedAt : 0
    return {
      id: FILE_ID,
      name: FILE_NAME,
      content: readContent(),
      createdAt: meta ? meta.createdAt : updatedAt,
      updatedAt,
      system: true
    }
  }

  window.SettingsStore = {
    KEY,
    META_KEY,
    FILE_ID,
    FILE_NAME,
    MAX_SIZE,
    defaults,
    normalize,
    load,
    ensure,
    save,
    validateText,
    saveText,
    reset,
    readContent,
    readMeta,
    file
  }
})()
