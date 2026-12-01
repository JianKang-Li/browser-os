(function () {
  let initCallback = null
  let initPayload = null
  let delivered = false

  const ctx = {
    instanceId: '',
    appId: '',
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
      ctx.writeGlobal('webos:settings', JSON.stringify(settings))
      ctx.post('app:settings', { settings })
    }
  }

  function deliver() {
    if (delivered || !initCallback || !initPayload) {
      return
    }
    delivered = true
    ctx.instanceId = initPayload.instanceId
    ctx.appId = initPayload.appId
    initCallback(ctx)
  }

  window.addEventListener('message', event => {
    if (event.source !== window.parent) {
      return
    }
    const message = event.data
    if (!message || typeof message !== 'object') {
      return
    }
    const payload = message.payload || {}
    switch (message.type) {
      case 'host:init':
        initPayload = { instanceId: payload.instanceId, appId: payload.appId }
        deliver()
        break
      case 'host:before-close': {
        let ok = true
        try {
          ok = typeof window.onHostBeforeClose === 'function' ? window.onHostBeforeClose() : true
        } catch (e) {
          ok = true
        }
        ctx.post('app:close-result', { ok: Boolean(ok) })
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
