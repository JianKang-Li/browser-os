/* WebOS PWA：Service Worker 注册、安装提示、新版本更新与状态广播 */
const Pwa = (() => {
  const ICON_INSTALL = '<svg viewBox="0 0 24 24"><path d="M5,20H19V18H5M19,9H15V3H9V9H5L12,16L19,9Z"/></svg>'
  const ICON_UPDATE = '<svg viewBox="0 0 24 24"><path d="M17.65,6.35C16.2,4.9 14.21,4 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20C15.73,20 18.84,17.45 19.73,14H17.65C16.83,16.33 14.61,18 12,18A6,6 0 0,1 6,12A6,6 0 0,1 12,6C13.66,6 15.14,6.69 16.22,7.78L13,11H20V4L17.65,6.35Z"/></svg>'

  const state = {
    supported: 'serviceWorker' in navigator,
    registered: false,
    controlled: false,
    installable: false,
    installed: false,
    updateReady: false
  }
  const listeners = []
  const standalone = window.matchMedia('(display-mode: standalone)')
  let registration = null
  let deferredPrompt = null
  let reloading = false

  function status() {
    return { ...state }
  }

  function emit() {
    const current = status()
    for (const listener of listeners) {
      try {
        listener(current)
      } catch (e) {}
    }
    renderButton(current)
  }

  function onChange(listener) {
    listeners.push(listener)
    listener(status())
  }

  function isStandalone() {
    return standalone.matches || window.navigator.standalone === true
  }

  function renderButton(current) {
    const button = $('pwaBtn')
    if (!button) {
      return
    }
    const mode = current.updateReady ? 'update' : current.installable ? 'install' : ''
    button.hidden = !mode
    button.dataset.mode = mode
    button.classList.toggle('update', mode === 'update')
    if (!mode) {
      return
    }
    button.innerHTML = mode === 'update' ? ICON_UPDATE : ICON_INSTALL
    button.title = mode === 'update' ? '有新版本可用，点击更新' : '安装 WebOS 到桌面'
  }

  async function install() {
    if (state.installed) {
      notify('WebOS 已安装，可从系统应用列表启动', 'success')
      return false
    }
    if (!deferredPrompt) {
      notify('当前浏览器未提供安装入口，请使用浏览器菜单中的「安装 WebOS」', 'error')
      return false
    }
    try {
      await deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice
      if (choice && choice.outcome === 'accepted') {
        deferredPrompt = null
        state.installable = false
        emit()
        return true
      }
      return false
    } catch (e) {
      deferredPrompt = null
      state.installable = false
      emit()
      notify('安装提示不可用，请使用浏览器菜单安装', 'error')
      return false
    }
  }

  async function update() {
    if (!state.updateReady) {
      notify('当前已是最新版本', 'success')
      return false
    }
    const confirmed = await Dialog.confirm('新版本已下载完成，刷新页面后生效，是否立即刷新？', { title: '应用更新', okText: '立即刷新' })
    if (!confirmed) {
      return false
    }
    applyUpdate()
    return true
  }

  function applyUpdate() {
    if (reloading) {
      return
    }
    reloading = true
    const waiting = registration && registration.waiting
    if (!waiting) {
      window.location.reload()
      return
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
    waiting.postMessage({ type: 'SKIP_WAITING' })
    // 兜底：控制器未变更（如首次受控）时也要完成刷新
    setTimeout(() => window.location.reload(), 3000)
  }

  function action(name) {
    if (name === 'install') {
      return install()
    }
    if (name === 'update') {
      return update()
    }
    return Promise.resolve(false)
  }

  function watch(reg) {
    const markReady = () => {
      if (!navigator.serviceWorker.controller || state.updateReady) {
        return
      }
      state.updateReady = true
      emit()
    }
    if (reg.waiting) {
      markReady()
    }
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing
      if (!worker) {
        return
      }
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed') {
          markReady()
        }
      })
    })
  }

  async function register() {
    try {
      registration = await navigator.serviceWorker.register('./sw.js', { scope: './' })
      state.registered = true
      watch(registration)
      emit()
      registration.update().catch(() => {})
    } catch (e) {
      console.warn('[WebOS] Service Worker 注册失败：', e)
    }
  }

  function init() {
    state.installed = isStandalone()
    state.controlled = Boolean(navigator.serviceWorker && navigator.serviceWorker.controller)
    const button = $('pwaBtn')
    if (button) {
      button.addEventListener('click', () => action(button.dataset.mode).catch(() => {}))
    }
    if (standalone.addEventListener) {
      standalone.addEventListener('change', event => {
        state.installed = event.matches
        emit()
      })
    }
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault()
      deferredPrompt = event
      state.installable = true
      emit()
    })
    window.addEventListener('appinstalled', () => {
      deferredPrompt = null
      state.installable = false
      state.installed = true
      emit()
      notify('WebOS 已安装到桌面', 'success')
    })
    if (!state.supported) {
      emit()
      return
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const first = !state.controlled
      state.controlled = Boolean(navigator.serviceWorker.controller)
      emit()
      if (first && !state.installed) {
        notify('离线缓存已就绪，断网也能打开 WebOS', 'success')
      }
    })
    register()
    emit()
  }

  return { init, onChange, status, action, install, update }
})()
