(function () {
  let initCallback = null
  let initPayload = null
  let delivered = false

  const ctx = {
    instanceId: '',
    appId: '',
    openFileId: '',
    key(name) {
      return `webos:${ctx.appId}:${ctx.instanceId}:${name}`
    },
    get(name, fallback) {
      const value = loadLS(ctx.key(name))
      return value === null ? fallback : value
    },
    getJSON(name, fallback) {
      return parseJSON(ctx.get(name, null), fallback)
    },
    set(name, value) {
      return saveLS(ctx.key(name), String(value))
    },
    setJSON(name, value) {
      return saveLS(ctx.key(name), JSON.stringify(value))
    },
    remove(name) {
      removeLS(ctx.key(name))
    },
    readGlobal(key) {
      return loadLS(key)
    },
    writeGlobal(key, value) {
      return saveLS(key, value)
    },
    post(type, payload) {
      window.parent.postMessage({ type, payload }, '*')
    },
    setTitle(title) {
      ctx.post('app:title', { title })
    },
    setDirty(dirty) {
      ctx.post('app:dirty', { dirty: Boolean(dirty) })
    },
    notify(message, level) {
      ctx.post('app:notify', { message, level })
    },
    fullscreen(enabled) {
      ctx.post('app:fullscreen', { enabled: Boolean(enabled) })
    },
    reload(reason) {
      ctx.post('app:request-reload', { reason })
    },
    saveSettings(settings) {
      const store = window.SettingsStore
      if (store && typeof store.save === 'function') {
        const result = store.save(settings)
        if (!result.ok) {
          return false
        }
        ctx.post('app:settings', { settings: result.settings })
        return true
      }
      if (!ctx.writeGlobal('webos:settings', JSON.stringify(settings))) {
        return false
      }
      ctx.post('app:settings', { settings })
      return true
    },
    openFile(fileId, appId) {
      ctx.post('app:open-file', { fileId, appId })
    },
    pwa(action) {
      ctx.post('app:pwa', { action })
    }
  }

  function deliver() {
    if (delivered || !initCallback || !initPayload) {
      return
    }
    delivered = true
    ctx.instanceId = initPayload.instanceId
    ctx.appId = initPayload.appId
    ctx.openFileId = initPayload.fileId || ''
    initCallback(ctx)
  }

  window.addEventListener('message', event => {
    if (event.source !== window.parent) {
      return
    }
    const expectedOrigin = window.location.origin
    if (expectedOrigin !== 'null' && event.origin !== expectedOrigin) {
      return
    }
    const message = event.data
    if (!message || typeof message !== 'object') {
      return
    }
    const payload = message.payload || {}
    switch (message.type) {
      case 'host:init':
        initPayload = { instanceId: payload.instanceId, appId: payload.appId, fileId: payload.fileId || '' }
        deliver()
        break
      case 'host:before-close': {
        let result = true
        try {
          result = typeof window.onHostBeforeClose === 'function' ? window.onHostBeforeClose() : true
        } catch (e) {
          result = true
        }
        if (result && typeof result.then === 'function') {
          // 需要用户确认时先告知宿主进入等待，避免 500ms 兜底超时直接关窗
          ctx.post('app:close-pending')
          result.then(
            ok => ctx.post('app:close-result', { ok: Boolean(ok) }),
            () => ctx.post('app:close-result', { ok: false })
          )
          break
        }
        ctx.post('app:close-result', { ok: Boolean(result) })
        break
      }
      case 'host:fullscreen-change':
        if (typeof window.onHostFullscreenChange === 'function') {
          window.onHostFullscreenChange(Boolean(payload.enabled))
        }
        break
      case 'host:resize':
        if (typeof window.onHostResize === 'function') {
          window.onHostResize(payload)
        }
        break
      case 'host:pwa-status':
        if (typeof window.onHostPwaStatus === 'function') {
          window.onHostPwaStatus(payload)
        }
        break
      default:
        break
    }
  })

  document.addEventListener('pointerdown', () => {
    if (delivered) {
      ctx.post('app:focus')
    }
  }, true)

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && delivered) {
      ctx.post('app:escape')
    }
  })

  window.WebOS = {
    init(callback) {
      initCallback = callback
      deliver()
    }
  }

  const announce = () => ctx.post('app:ready')
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', announce)
  } else {
    announce()
  }
})()
