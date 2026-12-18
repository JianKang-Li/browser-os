let settings = null
let pinned = []
let notifyTimer = null
let clockTimer = null
let menuCloseTimer = null
let backgroundTimer = null
let backgroundToken = 0
let backgroundProbe = null

const fileStore = FileStore.create()
const FILE_ICON = '<svg viewBox="0 0 24 24"><path d="M13,9V3.5L18.5,9M6,2H14L20,8V20A2,2 0 0,1 18,22H6C4.89,22 4,21.1 4,20V4C4,2.89 4.89,2 6,2M8,13H16V15H8V13M8,17H16V19H8V17Z"/></svg>'

function defaultSettings() {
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

function normalizeSettings(raw) {
  const base = defaultSettings()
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

function loadSettings() {
  return normalizeSettings(parseJSON(loadLS('webos:settings'), null))
}

function loadPinned() {
  const saved = parseJSON(loadLS('webos:taskbar:pinned'), null)
  if (!Array.isArray(saved)) {
    return [...DEFAULT_PINNED]
  }
  const valid = saved.filter(id => APP_MAP[id])
  return valid.length ? valid : [...DEFAULT_PINNED]
}

function applySettings(raw) {
  settings = normalizeSettings(raw)
  applyBackground(settings.background)
  applyTaskbarStyle()
  renderTaskbar()
  updateClock()
}

function applyBackground(bg) {
  const layer = $('desktopBg')
  const overlay = $('desktopOverlay')
  const token = ++backgroundToken
  clearTimeout(backgroundTimer)
  backgroundTimer = null
  if (backgroundProbe) {
    backgroundProbe.onload = null
    backgroundProbe.onerror = null
    backgroundProbe = null
  }
  layer.style.filter = bg.blur ? `blur(${bg.blur}px)` : ''
  layer.style.backgroundImage = ''
  layer.style.backgroundSize = ''
  layer.style.backgroundRepeat = ''
  layer.style.backgroundColor = '#1e1e1e'
  overlay.style.opacity = String(bg.overlay)

  if (bg.type === 'color') {
    layer.style.backgroundColor = bg.color
    return
  }
  if (bg.type === 'gradient') {
    layer.style.backgroundImage = `linear-gradient(${bg.gradient.angle}deg, ${bg.gradient.from}, ${bg.gradient.to})`
    return
  }
  const url = normalizeHttpUrl(bg.url)
  if (!url) {
    return
  }
  const probe = new Image()
  backgroundProbe = probe
  let settled = false
  const settle = () => {
    if (settled || token !== backgroundToken) {
      return false
    }
    settled = true
    if (backgroundProbe === probe) {
      backgroundProbe = null
    }
    clearTimeout(backgroundTimer)
    backgroundTimer = null
    return true
  }
  const fail = () => {
    if (!settle()) {
      return
    }
    layer.style.backgroundImage = ''
    notify('背景图片加载失败，已回退默认背景', 'error')
  }
  probe.onload = () => {
    if (!settle()) {
      return
    }
    layer.style.backgroundImage = `url("${url}")`
    layer.style.backgroundSize = bg.repeat ? 'auto' : bg.fit
    layer.style.backgroundRepeat = bg.repeat ? 'repeat' : 'no-repeat'
  }
  probe.onerror = fail
  backgroundTimer = setTimeout(fail, 5000)
  probe.src = url
}

function applyTaskbarStyle() {
  const taskbar = $('taskbar')
  taskbar.classList.toggle('align-center', settings.taskbar.align === 'center')
  taskbar.classList.toggle('show-labels', settings.taskbar.showLabels)
}

function notify(message, level = 'success') {
  const box = $('notification')
  $('notificationText').textContent = message
  box.className = `notification ${level}`
  box.classList.add('show')
  clearTimeout(notifyTimer)
  notifyTimer = setTimeout(() => box.classList.remove('show'), 2500)
}

function updateClock() {
  const now = new Date()
  $('clock').textContent = formatClock(now, !settings.taskbar.clock24h)
  $('clock').title = formatDate(now)
}

function renderIcons() {
  const wrap = $('desktopIcons')
  wrap.innerHTML = ''
  for (const app of APPS) {
    const button = document.createElement('button')
    button.className = 'desktop-icon'
    button.title = app.name
    button.dataset.appId = app.id
    button.innerHTML = `${app.icon}<span>${app.name}</span>`
    button.addEventListener('click', () => selectIcon(button))
    button.addEventListener('dblclick', () => WM.open(app.id))
    button.addEventListener('contextmenu', event => {
      event.preventDefault()
      showContextMenu(event.clientX, event.clientY, appMenuItems(app.id))
    })
    wrap.appendChild(button)
  }
  for (const file of fileStore.list()) {
    const button = document.createElement('button')
    button.className = 'desktop-icon'
    button.title = file.name
    button.dataset.fileId = file.id
    button.innerHTML = `${FILE_ICON}<span>${escapeHtml(file.name)}</span>`
    button.addEventListener('click', () => selectIcon(button))
    button.addEventListener('dblclick', () => openFileWith(file, defaultAppFor(file)))
    button.addEventListener('contextmenu', event => {
      event.preventDefault()
      showContextMenu(event.clientX, event.clientY, fileMenuItems(file))
    })
    wrap.appendChild(button)
  }
}

function selectIcon(button) {
  for (const item of $('desktopIcons').children) {
    item.classList.toggle('selected', item === button)
  }
}

function defaultAppFor(file) {
  return /\.js$/i.test(file.name) ? 'js-runner' : 'notepad'
}

function openFileWith(file, appId) {
  WM.open(appId, { fileId: file.id })
}

function fileMenuItems(file) {
  return [
    { label: '用记事本打开', action: () => openFileWith(file, 'notepad') },
    { label: '用代码运行器打开', action: () => openFileWith(file, 'js-runner') },
    { label: '下载', action: () => downloadFileEntry(file) },
    { separator: true },
    { label: '重命名', action: () => renameFile(file) },
    { label: '删除', action: () => deleteFile(file), danger: true }
  ]
}

function mimeTypeFor(name) {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
  const types = {
    js: 'text/javascript;charset=utf-8',
    json: 'application/json;charset=utf-8',
    md: 'text/markdown;charset=utf-8',
    html: 'text/html;charset=utf-8',
    css: 'text/css;charset=utf-8',
    csv: 'text/csv;charset=utf-8',
    txt: 'text/plain;charset=utf-8'
  }
  return types[ext] || 'text/plain;charset=utf-8'
}

function downloadFileEntry(file) {
  downloadFile(file.name, file.content, mimeTypeFor(file.name))
  notify(`已下载 ${file.name}`, 'success')
}

async function renameFile(file) {
  const dot = file.name.lastIndexOf('.')
  const suffix = dot > 0 ? file.name.slice(dot) : ''
  const input = await Dialog.prompt('请输入新的文件名（可自定义后缀）', file.name, { title: '重命名' })
  if (input === null) {
    return
  }
  const result = fileStore.rename(file.id, FileStore.cleanName(input, suffix))
  if (!result.ok) {
    notify(result.error, 'error')
    return
  }
  renderIcons()
  notify(`已重命名为 ${result.file.name}`, 'success')
}

async function deleteFile(file) {
  const confirmed = await Dialog.confirm(`确定删除文件「${file.name}」吗？删除后不可恢复。`, { title: '删除文件', okText: '删除', danger: true })
  if (!confirmed) {
    return
  }
  if (!fileStore.remove(file.id)) {
    notify('删除失败，浏览器存储不可用', 'error')
    return
  }
  renderIcons()
  notify(`已删除 ${file.name}`, 'success')
}

function renderStartMenu() {
  const grid = $('startMenuGrid')
  grid.innerHTML = ''
  for (const app of APPS) {
    const button = document.createElement('button')
    button.className = 'start-menu-item'
    button.dataset.appId = app.id
    button.innerHTML = `${app.icon}<span>${app.name}</span>`
    button.addEventListener('click', () => {
      WM.open(app.id)
      closeStartMenu()
    })
    button.addEventListener('contextmenu', event => {
      event.preventDefault()
      showContextMenu(event.clientX, event.clientY, appMenuItems(app.id))
    })
    grid.appendChild(button)
  }
}

function renderTaskbar() {
  const wrap = $('taskbarApps')
  const runs = new Map()
  for (const win of WM.list()) {
    if (!runs.has(win.appId)) {
      runs.set(win.appId, [])
    }
    runs.get(win.appId).push(win)
  }
  const ids = [...pinned]
  for (const appId of runs.keys()) {
    if (!ids.includes(appId)) {
      ids.push(appId)
    }
  }
  wrap.innerHTML = ''
  for (const appId of ids) {
    const app = APP_MAP[appId]
    if (!app) {
      continue
    }
    const wins = runs.get(appId) || []
    const active = wins.some(win => win.id === WM.activeId)
    const button = document.createElement('button')
    button.className = 'taskbar-app' + (wins.length ? ' running' : '') + (active ? ' active' : '')
    button.dataset.appId = appId
    button.title = app.name
    button.innerHTML = `${app.icon}<span class="app-label">${app.name}</span><span class="app-indicator"></span>`
    button.addEventListener('click', () => handleTaskbarClick(appId, wins))
    button.addEventListener('contextmenu', event => {
      event.preventDefault()
      showContextMenu(event.clientX, event.clientY, appMenuItems(appId))
    })
    button.addEventListener('pointerdown', event => startTaskbarSort(event, button))
    if (wins.length > 1) {
      button.addEventListener('mouseenter', () => showTaskbarMenu(appId, button, wins))
      button.addEventListener('mouseleave', scheduleTaskbarMenuClose)
    }
    wrap.appendChild(button)
  }
}

function handleTaskbarClick(appId, wins) {
  if (Date.now() - (handleTaskbarClick.lastSort || 0) < 400) {
    return
  }
  if (!wins.length) {
    WM.open(appId)
    return
  }
  const active = wins.find(win => win.id === WM.activeId)
  if (active && active.state !== 'minimized') {
    WM.minimize(active.id)
    return
  }
  const target = wins.slice().sort((a, b) => b.z - a.z)[0]
  if (target.state === 'minimized') {
    WM.restore(target.id)
  } else {
    WM.focus(target.id)
  }
}

function startTaskbarSort(event, button) {
  if (event.button !== 0) {
    return
  }
  const startX = event.clientX
  let moved = false
  const onMove = moveEvent => {
    if (!moved && Math.abs(moveEvent.clientX - startX) < 6) {
      return
    }
    moved = true
    button.classList.add('dragging')
    const target = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)
    const item = target && target.closest('.taskbar-app')
    if (item && item !== button && item.parentNode === button.parentNode) {
      const rect = item.getBoundingClientRect()
      const after = moveEvent.clientX > rect.left + rect.width / 2
      item.parentNode.insertBefore(button, after ? item.nextSibling : item)
    }
  }
  const onUp = () => {
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
    button.classList.remove('dragging')
    if (!moved) {
      return
    }
    handleTaskbarClick.lastSort = Date.now()
    pinned = Array.from($('taskbarApps').children).map(el => el.dataset.appId)
    saveLS('webos:taskbar:pinned', JSON.stringify(pinned))
    renderTaskbar()
  }
  document.addEventListener('pointermove', onMove)
  document.addEventListener('pointerup', onUp)
}

function showTaskbarMenu(appId, anchor, wins) {
  clearTimeout(menuCloseTimer)
  const menu = $('taskbarMenu')
  menu.innerHTML = wins.map((win, index) => `<button class="taskbar-menu-item" data-id="${escapeHtml(win.id)}"><span class="menu-title">${escapeHtml(win.title || win.app.name)} (${index + 1})</span></button>`).join('')
  menu.classList.add('open')
  const rect = anchor.getBoundingClientRect()
  menu.style.left = `${clamp(rect.left, 8, window.innerWidth - menu.offsetWidth - 8)}px`
  menu.style.top = `${Math.max(8, rect.top - menu.offsetHeight - 8)}px`
}

function scheduleTaskbarMenuClose() {
  clearTimeout(menuCloseTimer)
  menuCloseTimer = setTimeout(() => $('taskbarMenu').classList.remove('open'), 200)
}

function appMenuItems(appId) {
  const app = APP_MAP[appId]
  const items = [{ label: '新建窗口', action: () => WM.open(appId) }]
  const last = loadLS(`webos:lastInstance:${appId}`)
  if (last && loadLS(`webos:${appId}:${last}:draft`) !== null) {
    items.push({ label: '恢复上次关闭内容', action: () => WM.open(appId, { instanceId: last }) })
  }
  items.push({ separator: true })
  if (pinned.includes(appId)) {
    items.push({ label: '从任务栏取消固定', action: () => togglePin(appId) })
  } else {
    items.push({ label: '固定到任务栏', action: () => togglePin(appId) })
  }
  if (WM.ofApp(appId).length) {
    items.push({ separator: true })
    items.push({ label: '关闭所有窗口', action: () => WM.closeAll(appId) })
  }
  return items
}

function togglePin(appId) {
  if (pinned.includes(appId)) {
    pinned = pinned.filter(id => id !== appId)
  } else {
    pinned = [...pinned, appId]
  }
  saveLS('webos:taskbar:pinned', JSON.stringify(pinned))
  renderTaskbar()
}

let menuHideHandler = null
function showContextMenu(x, y, items) {
  const menu = $('contextMenu')
  menu.innerHTML = ''
  for (const item of items) {
    if (item.separator) {
      const separator = document.createElement('div')
      separator.className = 'context-menu-separator'
      menu.appendChild(separator)
      continue
    }
    const button = document.createElement('button')
    button.className = 'context-menu-item' + (item.danger ? ' danger' : '')
    button.textContent = item.label
    button.disabled = Boolean(item.disabled)
    button.addEventListener('click', () => {
      hideContextMenu()
      if (item.action) {
        item.action()
      }
    })
    menu.appendChild(button)
  }
  menu.classList.add('open')
  menu.style.left = '0px'
  menu.style.top = '0px'
  const rect = menu.getBoundingClientRect()
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`
  if (!menuHideHandler) {
    menuHideHandler = event => {
      if (!event.target.closest('.context-menu')) {
        hideContextMenu()
      }
    }
    document.addEventListener('pointerdown', menuHideHandler, true)
  }
}

function hideContextMenu() {
  $('contextMenu').classList.remove('open')
  if (menuHideHandler) {
    document.removeEventListener('pointerdown', menuHideHandler, true)
    menuHideHandler = null
  }
}

function toggleStartMenu() {
  const menu = $('startMenu')
  const open = !menu.classList.contains('open')
  menu.classList.toggle('open', open)
  hideContextMenu()
}

function closeStartMenu() {
  $('startMenu').classList.remove('open')
}

function bindEvents() {
  $('startBtn').addEventListener('click', event => {
    event.stopPropagation()
    toggleStartMenu()
  })
  $('startMenu').addEventListener('click', event => event.stopPropagation())
  document.addEventListener('click', () => {
    closeStartMenu()
    $('taskbarMenu').classList.remove('open')
  })
  $('desktopIcons').addEventListener('click', event => {
    if (event.target !== event.currentTarget) {
      return
    }
    for (const icon of $('desktopIcons').children) {
      icon.classList.remove('selected')
    }
  })
  $('fullscreenBtn').addEventListener('click', toggleBrowserFullscreen)
  document.addEventListener('fullscreenchange', () => {
    $('fullscreenBtn').classList.toggle('active', Boolean(document.fullscreenElement))
  })
  document.addEventListener('keydown', event => {
    if (Dialog.isOpen()) {
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      const activeWin = WM.get(WM.activeId)
      if (activeWin) {
        WM.setFocusMode(activeWin.id, activeWin.state !== 'focus')
      }
      return
    }
    if (event.key !== 'Escape') {
      return
    }
    if ($('contextMenu').classList.contains('open')) {
      hideContextMenu()
      return
    }
    if ($('startMenu').classList.contains('open')) {
      closeStartMenu()
      return
    }
    if (WM.hasFocusMode()) {
      WM.exitAnyFocusMode()
    }
  })
  $('taskbarMenu').addEventListener('click', event => {
    const item = event.target.closest('.taskbar-menu-item')
    if (!item) {
      return
    }
    $('taskbarMenu').classList.remove('open')
    WM.focus(item.dataset.id)
  })
  $('taskbarMenu').addEventListener('mouseenter', () => clearTimeout(menuCloseTimer))
  $('taskbarMenu').addEventListener('mouseleave', scheduleTaskbarMenuClose)
  window.addEventListener('resize', updateClock)
  window.addEventListener('storage', event => {
    if (event.key === 'webos:files') {
      renderIcons()
    }
  })
}

async function toggleBrowserFullscreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else {
      await document.documentElement.requestFullscreen()
    }
  } catch (e) {
    notify('当前浏览器不支持网页全屏', 'error')
  }
}

function migrateLegacy() {
  const legacyKeys = [
    ['jsRunner_savedCode', 'js-runner'],
    ['webTools_base64_input', 'base64'],
    ['webTools_tokenQuota', 'token-quota']
  ]
  for (const [oldKey, appId] of legacyKeys) {
    const value = loadLS(oldKey)
    if (value === null) {
      continue
    }
    const target = `webos:${appId}:legacy:draft`
    if (loadLS(target) === null) {
      if (!saveLS(target, value)) {
        continue
      }
      saveLS(`webos:lastInstance:${appId}`, 'legacy')
    }
    removeLS(oldKey)
  }
}

document.addEventListener('DOMContentLoaded', () => {
  WM.init({ layer: $('windows'), shield: $('dragShield') })
  Bridge.init()
  Pwa.init()
  migrateLegacy()
  pinned = loadPinned()
  settings = loadSettings()
  applySettings(settings)
  renderIcons()
  renderStartMenu()
  bindEvents()
  updateClock()
  clockTimer = setInterval(updateClock, 10000)
  WM.on(() => {
    renderTaskbar()
    $('taskbarMenu').classList.remove('open')
  })
})
