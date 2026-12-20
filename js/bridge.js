const Bridge = (() => {
  function init() {
    window.addEventListener('message', handleMessage)
    Pwa.onChange(status => {
      for (const win of WM.list()) {
        WM.send(win, 'host:pwa-status', status)
      }
    })
  }

  function handleMessage(event) {
    const expectedOrigin = window.location.origin
    if (expectedOrigin !== 'null' && event.origin !== expectedOrigin) {
      return
    }
    const win = WM.findBySource(event.source)
    if (!win) {
      return
    }
    const message = event.data
    if (!message || typeof message !== 'object') {
      return
    }
    const payload = message.payload || {}
    switch (message.type) {
      case 'app:ready':
        WM.send(win, 'host:init', { instanceId: win.id, appId: win.appId, fileId: win.fileId })
        WM.send(win, 'host:pwa-status', Pwa.status())
        break
      case 'app:title':
        WM.setTitle(win, payload.title)
        break
      case 'app:dirty':
        WM.setDirty(win.id, payload.dirty)
        break
      case 'app:focus':
        WM.focus(win.id)
        break
      case 'app:escape':
        WM.exitAnyFocusMode()
        break
      case 'app:notify':
        notify(payload.message, payload.level)
        break
      case 'app:fullscreen':
        WM.setFocusMode(win.id, Boolean(payload.enabled))
        break
      case 'app:settings':
        applySettings(payload.settings)
        break
      case 'app:open-file': {
        const appId = payload.appId === 'js-runner' ? 'js-runner' : 'notepad'
        const file = typeof payload.fileId === 'string' ? fileStore.get(payload.fileId) : null
        if (!file || !APP_MAP[appId]) {
          break
        }
        if (file.system && appId !== 'notepad') {
          openFileWith(file, 'notepad')
          break
        }
        openFileWith(file, appId)
        break
      }
      case 'app:request-reload':
        notify(payload.reason || '正在刷新…', 'success')
        setTimeout(() => window.location.reload(), 600)
        break
      case 'app:close-result':
        WM.confirmClose(win.id, Boolean(payload.ok))
        break
      case 'app:close-pending':
        WM.holdClose(win.id)
        break
      case 'app:pwa':
        Pwa.action(payload.action).catch(() => {})
        break
      default:
        break
    }
  }

  return { init }
})()
