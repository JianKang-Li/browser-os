const WM = (() => {
  const TASKBAR_HEIGHT = 48
  const MIN_WIDTH = 320
  const MIN_HEIGHT = 240
  const windows = new Map()
  const listeners = []
  let activeId = null
  let zCounter = 100
  let layer = null
  let shield = null
  let idSeq = 0

  function on(listener) {
    listeners.push(listener)
  }

  function emit() {
    for (const listener of listeners) {
      listener()
    }
  }

  function workarea() {
    return { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight - TASKBAR_HEIGHT }
  }

  function get(id) {
    return windows.get(id) || null
  }

  function list() {
    return Array.from(windows.values())
  }

  function ofApp(appId) {
    return list().filter(win => win.appId === appId)
  }

  function hasStoredInstance(appId, id) {
    try {
      const prefix = `webos:${appId}:${id}:`
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i)
        if (key && key.startsWith(prefix)) {
          return true
        }
      }
    } catch (e) {}
    return false
  }

  function nextId(appId) {
    let id
    do {
      idSeq += 1
      id = `${appId}-${idSeq}`
      // 新窗口跳过已有草稿的实例，避免刷新后双击图标自动载入旧内容
    } while (windows.has(id) || hasStoredInstance(appId, id))
    return id
  }

  function setRect(win, rect) {
    win.rect = {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      w: Math.round(Math.max(rect.w, MIN_WIDTH)),
      h: Math.round(Math.max(rect.h, MIN_HEIGHT))
    }
    win.el.style.left = `${win.rect.x}px`
    win.el.style.top = `${win.rect.y}px`
    win.el.style.width = `${win.rect.w}px`
    win.el.style.height = `${win.rect.h}px`
  }

  function initialRect(app) {
    const area = workarea()
    const offset = (windows.size % 8) * 24
    const width = Math.min(app.width, area.w - 40)
    const height = Math.min(app.height, area.h - 40)
    const x = clamp(Math.round((area.w - width) / 2) - 80 + offset, 8, area.w - width - 8)
    const y = clamp(Math.round((area.h - height) / 2) - 60 + offset, 8, area.h - height - 8)
    return { x, y, w: width, h: height }
  }

  function template(app, id) {
    return `
      <div class="window-titlebar" data-role="titlebar">
        <span class="window-icon">${app.icon}</span>
        <span class="window-title"></span>
        <div class="window-controls">
          <button class="window-btn" type="button" data-action="minimize" title="最小化">─</button>
          <button class="window-btn" type="button" data-action="maximize" title="最大化">□</button>
          <button class="window-btn close" type="button" data-action="close" title="关闭">✕</button>
        </div>
      </div>
      <div class="window-body">
        <iframe title="${app.name}" sandbox="allow-scripts allow-same-origin allow-modals allow-downloads allow-forms" allow="fullscreen" allowfullscreen></iframe>
      </div>
      ${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(dir => `<div class="resize-handle ${dir}" data-dir="${dir}"></div>`).join('')}
    `
  }

  function open(appId, options = {}) {
    const app = APP_MAP[appId]
    if (!app) {
      return null
    }
    if (app.singleton) {
      const existing = ofApp(appId)[0]
      if (existing) {
        if (existing.state === 'minimized') {
          restore(existing.id)
        }
        focus(existing.id)
        return existing
      }
    }
    const requestedId = options.instanceId
    const id = typeof requestedId === 'string' && /^[a-z0-9-]+$/.test(requestedId) ? requestedId : nextId(appId)
    if (windows.has(id)) {
      focus(id)
      return windows.get(id)
    }
    const win = { id, appId, app, fileId: options.fileId || null, title: '', dirty: false, state: 'normal', prevState: 'normal', z: 0 }
    const el = document.createElement('div')
    el.className = 'window'
    el.dataset.id = id
    el.innerHTML = template(app, id)
    win.el = el
    win.iframe = el.querySelector('iframe')
    win.iframe.src = app.url
    setRect(win, initialRect(app))
    el.querySelector('.window-title').textContent = app.name
    layer.appendChild(el)
    windows.set(id, win)
    bindWindow(win)
    focus(id)
    emit()
    return win
  }

  function bindWindow(win) {
    const el = win.el
    const titlebar = el.querySelector('[data-role="titlebar"]')

    titlebar.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest('button')) {
        return
      }
      event.preventDefault()
      startDrag(win, event)
    })

    titlebar.addEventListener('dblclick', event => {
      if (event.target.closest('button')) {
        return
      }
      toggleMaximize(win.id)
    })

    titlebar.addEventListener('contextmenu', event => {
      event.preventDefault()
      if (typeof showContextMenu === 'function') {
        showContextMenu(event.clientX, event.clientY, windowMenuItems(win))
      }
    })

    el.querySelector('.window-controls').addEventListener('click', event => {
      const button = event.target.closest('button')
      if (!button) {
        return
      }
      if (button.dataset.action === 'minimize') {
        minimize(win.id)
      } else if (button.dataset.action === 'maximize') {
        toggleMaximize(win.id)
      } else if (button.dataset.action === 'close') {
        close(win.id)
      }
    })

    el.querySelector('.window-body').addEventListener('pointerdown', () => focus(win.id))

    for (const handle of el.querySelectorAll('.resize-handle')) {
      handle.addEventListener('pointerdown', event => {
        if (event.button !== 0) {
          return
        }
        event.preventDefault()
        startResize(win, handle.dataset.dir, event)
      })
    }

    win.iframe.addEventListener('load', () => {
      // App 会在加载后发送 app:ready，这里只保证焦点状态正确
      focus(win.id)
    })
  }

  function windowMenuItems(win) {
    return [
      { label: win.state === 'maximized' ? '还原' : '最大化', action: () => toggleMaximize(win.id) },
      { label: '最小化', action: () => minimize(win.id) },
      { label: win.state === 'focus' ? '退出专注模式' : '专注模式', action: () => setFocusMode(win.id, win.state !== 'focus') },
      { separator: true },
      { label: '关闭', action: () => close(win.id) }
    ]
  }

  function startDrag(win, event) {
    if (win.state === 'focus') {
      return
    }
    if (win.state === 'maximized') {
      const area = workarea()
      const ratio = area.w ? (event.clientX - area.x) / area.w : 0.5
      const rect = { ...win.restoreRect }
      exitMaximize(win, rect)
      win.rect.x = Math.round(event.clientX - rect.w * ratio)
      win.rect.y = Math.round(event.clientY - 16)
      setRect(win, win.rect)
    }
    const offsetX = event.clientX - win.rect.x
    const offsetY = event.clientY - win.rect.y
    beginPointerSession(win, 'move', (ev) => {
      const area = workarea()
      const maxX = window.innerWidth - 60
      const minX = 60 - win.rect.w
      const x = clamp(ev.clientX - offsetX, minX, maxX)
      const y = clamp(ev.clientY - offsetY, 0, area.h - 32)
      setRect(win, { x, y, w: win.rect.w, h: win.rect.h })
    })
  }

  function startResize(win, dir, event) {
    const startX = event.clientX
    const startY = event.clientY
    const origin = { ...win.rect }
    const area = workarea()
    beginPointerSession(win, `resize-${dir}`, (ev) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      let { x, y, w, h } = origin
      if (dir.includes('e')) {
        w = clamp(origin.w + dx, MIN_WIDTH, Math.max(MIN_WIDTH, area.w - origin.x))
      }
      if (dir.includes('s')) {
        h = clamp(origin.h + dy, MIN_HEIGHT, Math.max(MIN_HEIGHT, area.h - origin.y))
      }
      if (dir.includes('w')) {
        w = clamp(origin.w - dx, MIN_WIDTH, origin.x + origin.w)
        x = origin.x + origin.w - w
      }
      if (dir.includes('n')) {
        h = clamp(origin.h - dy, MIN_HEIGHT, origin.y + origin.h)
        y = origin.y + origin.h - h
      }
      setRect(win, { x: Math.max(0, x), y: Math.max(0, y), w, h })
    })
  }

  function beginPointerSession(win, mode, onMove) {
    focus(win.id)
    shield.classList.add('active')
    shield.dataset.cursor = mode === 'move' ? 'move' : 'default'
    const move = event => onMove(event)
    const up = () => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
      shield.classList.remove('active')
      shield.dataset.cursor = ''
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
  }

  function focus(id) {
    const win = windows.get(id)
    if (!win) {
      return
    }
    if (win.state === 'minimized') {
      restore(id)
      return
    }
    activeId = id
    win.z = ++zCounter
    win.el.style.zIndex = String(win.z)
    for (const other of windows.values()) {
      other.el.classList.toggle('inactive', other.id !== id)
    }
    emit()
  }

  function minimize(id) {
    const win = windows.get(id)
    if (!win) {
      return
    }
    if (win.state === 'focus') {
      exitFocus(win)
    }
    win.prevState = win.state === 'minimized' ? win.prevState : win.state
    win.state = 'minimized'
    win.el.classList.add('minimized')
    if (activeId === id) {
      activeId = null
    }
    emit()
  }

  function restore(id) {
    const win = windows.get(id)
    if (!win) {
      return
    }
    if (win.state !== 'minimized') {
      focus(id)
      return
    }
    win.state = win.prevState || 'normal'
    win.el.classList.remove('minimized')
    if (win.state === 'maximized') {
      win.el.classList.add('maximized')
      setRect(win, workarea())
    }
    updateMaxButton(win)
    focus(id)
  }

  function maximize(win) {
    if (win.state === 'focus') {
      exitFocus(win)
    }
    if (win.state === 'maximized') {
      return
    }
    win.restoreRect = { ...win.rect }
    win.state = 'maximized'
    win.el.classList.add('maximized')
    setRect(win, workarea())
    updateMaxButton(win)
    emit()
  }

  function exitMaximize(win, rect) {
    win.state = 'normal'
    win.el.classList.remove('maximized')
    setRect(win, rect || win.restoreRect)
    updateMaxButton(win)
    emit()
  }

  function toggleMaximize(id) {
    const win = windows.get(id)
    if (!win) {
      return
    }
    if (win.state === 'focus') {
      setFocusMode(id, false)
      return
    }
    if (win.state === 'maximized') {
      exitMaximize(win)
      focus(id)
      return
    }
    maximize(win)
    focus(id)
  }

  function updateMaxButton(win) {
    const button = win.el.querySelector('[data-action="maximize"]')
    button.textContent = win.state === 'maximized' ? '❐' : '□'
    button.title = win.state === 'maximized' ? '还原' : '最大化'
  }

  function setFocusMode(id, enabled) {
    const win = windows.get(id)
    if (!win) {
      return
    }
    if (enabled) {
      if (win.state === 'focus') {
        focus(id)
        return
      }
      for (const other of windows.values()) {
        if (other.state === 'focus') {
          exitFocus(other)
        }
      }
      win.prevState = win.state
      win.restoreRect = { ...win.rect }
      win.state = 'focus'
      win.el.classList.add('focus-mode')
      document.body.classList.add('focus-mode')
      setRect(win, { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight })
      focus(id)
      send(win, 'host:fullscreen-change', { enabled: true })
    } else {
      exitFocus(win)
    }
    emit()
  }

  function exitFocus(win) {
    if (win.state !== 'focus') {
      return
    }
    win.state = win.prevState === 'maximized' ? 'maximized' : 'normal'
    win.el.classList.remove('focus-mode')
    document.body.classList.remove('focus-mode')
    if (win.state === 'maximized') {
      win.el.classList.add('maximized')
      setRect(win, workarea())
    } else {
      setRect(win, win.restoreRect)
    }
    updateMaxButton(win)
    send(win, 'host:fullscreen-change', { enabled: false })
    emit()
  }

  function hasFocusMode() {
    return list().some(win => win.state === 'focus')
  }

  function exitAnyFocusMode() {
    for (const win of windows.values()) {
      if (win.state === 'focus') {
        exitFocus(win)
        return true
      }
    }
    return false
  }

  function setTitle(win, title) {
    win.title = title || ''
    const label = !title || title === win.app.name ? win.app.name : `${win.app.name} - ${title}`
    win.el.querySelector('.window-title').textContent = label
    emit()
  }

  function setDirty(id, dirty) {
    const win = windows.get(id)
    if (win) {
      win.dirty = Boolean(dirty)
    }
  }

  function close(id) {
    const win = windows.get(id)
    if (!win) {
      return
    }
    if (win.pendingClose) {
      return
    }
    if (!win.dirty) {
      destroy(win)
      return
    }
    win.pendingClose = true
    send(win, 'host:before-close', { reason: 'dirty' })
    clearTimeout(win.closeTimer)
    win.closeTimer = setTimeout(() => destroy(win), 500)
  }

  function holdClose(id) {
    const win = windows.get(id)
    if (!win || !win.pendingClose) {
      return
    }
    clearTimeout(win.closeTimer)
  }

  function confirmClose(id, ok) {
    const win = windows.get(id)
    if (!win || !win.pendingClose) {
      return
    }
    clearTimeout(win.closeTimer)
    win.pendingClose = false
    if (ok) {
      destroy(win)
    }
  }

  function destroy(win) {
    clearTimeout(win.closeTimer)
    if (win.iframe) {
      win.iframe.src = 'about:blank'
    }
    win.el.remove()
    windows.delete(win.id)
    if (activeId === win.id) {
      activeId = null
      const top = list().filter(item => item.state !== 'minimized').sort((a, b) => b.z - a.z)[0]
      if (top) {
        activeId = top.id
        top.el.classList.remove('inactive')
      }
    }
    if (!hasFocusMode()) {
      document.body.classList.remove('focus-mode')
    }
    saveLS(`webos:lastInstance:${win.appId}`, win.id)
    emit()
  }

  function closeAll(appId) {
    for (const win of ofApp(appId)) {
      if (win.dirty) {
        close(win.id)
      } else {
        destroy(win)
      }
    }
  }

  function findBySource(source) {
    for (const win of windows.values()) {
      if (win.iframe && win.iframe.contentWindow === source) {
        return win
      }
    }
    return null
  }

  function send(win, type, payload) {
    if (win.iframe && win.iframe.contentWindow) {
      win.iframe.contentWindow.postMessage({ type, payload }, '*')
    }
  }

  function clampToWorkarea(rect, area) {
    const w = Math.min(rect.w, window.innerWidth)
    const h = Math.min(rect.h, area.h)
    const x = clamp(rect.x, 60 - w, window.innerWidth - 60)
    const y = clamp(rect.y, 0, Math.max(0, area.h - 32))
    return { x, y, w, h }
  }

  function handleViewportResize() {
    const area = workarea()
    for (const win of windows.values()) {
      if (win.restoreRect) {
        win.restoreRect = clampToWorkarea(win.restoreRect, area)
      }
      if (win.state === 'focus') {
        setRect(win, { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight })
      } else if (win.state === 'maximized') {
        setRect(win, area)
      } else {
        setRect(win, clampToWorkarea(win.rect, area))
      }
    }
  }

  function init(options) {
    layer = options.layer
    shield = options.shield
    window.addEventListener('resize', handleViewportResize)
  }

  return {
    init,
    on,
    open,
    close,
    confirmClose,
    holdClose,
    closeAll,
    focus,
    minimize,
    restore,
    toggleMaximize,
    setFocusMode,
    setTitle,
    setDirty,
    exitAnyFocusMode,
    hasFocusMode,
    findBySource,
    get,
    list,
    ofApp,
    send,
    get activeId() {
      return activeId
    }
  }
})()
