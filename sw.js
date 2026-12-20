/* WebOS 离线缓存：安装时预缓存外壳与 App 资源，运行时缓存优先并后台更新 */
const CACHE_VERSION = '5'
const CACHE_NAME = `webos-shell-v${CACHE_VERSION}`
const CACHE_PREFIX = 'webos-shell-'

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './css/base.css',
  './css/desktop.css',
  './css/window.css',
  './js/utils.js',
  './js/registry.js',
  './js/window-manager.js',
  './js/pwa.js',
  './js/bridge.js',
  './js/desktop.js',
  './shared/app.css',
  './shared/app-utils.js',
  './shared/dialog.css',
  './shared/dialog.js',
  './shared/settings-store.js',
  './shared/file-manager.js',
  './shared/find-replace.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
]

const SHELL_URL = new URL('./index.html', self.registration.scope).href

function scopeUrl(path) {
  return new URL(path, self.registration.scope).href
}

function inScope(url) {
  const scope = new URL(self.registration.scope)
  return url.origin === scope.origin && url.pathname.startsWith(scope.pathname)
}

function addLocalAsset(ref, baseUrl, urls) {
  if (!ref || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) {
    return
  }
  let url
  try {
    url = new URL(ref, baseUrl)
  } catch (error) {
    return
  }
  url.hash = ''
  if (!inScope(url)) {
    return
  }
  urls.add(url.href)
}

// 新增 App 只需在 js/registry.js 登记，预缓存清单从应用清单自动收集
async function collectAppAssets(urls) {
  const registryUrl = scopeUrl('./js/registry.js')
  let source = ''
  try {
    const response = await fetch(new Request(registryUrl, { cache: 'reload' }))
    if (!response.ok) {
      return
    }
    source = await response.text()
  } catch (error) {
    console.warn('[WebOS] 读取应用清单失败', error)
    return
  }
  const appPattern = /\burl\s*:\s*['"]([^'"]+)['"]/g
  let match
  while ((match = appPattern.exec(source))) {
    let appUrl
    try {
      appUrl = new URL(match[1], self.registration.scope)
    } catch (error) {
      continue
    }
    appUrl.hash = ''
    if (!inScope(appUrl)) {
      continue
    }
    urls.add(appUrl.href)
    try {
      const response = await fetch(new Request(appUrl.href, { cache: 'reload' }))
      if (!response.ok) {
        continue
      }
      const html = await response.text()
      const refPattern = /<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*["']([^"']+)["'][^>]*>/gi
      let ref
      while ((ref = refPattern.exec(html))) {
        addLocalAsset(ref[1], appUrl, urls)
      }
    } catch (error) {
      console.warn('[WebOS] 预缓存 App 页面失败', appUrl.href, error)
    }
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shellUrls = new Set(SHELL_ASSETS.map(scopeUrl))
    const urls = new Set(shellUrls)
    await collectAppAssets(urls)
    const cache = await caches.open(CACHE_NAME)
    // cache: 'reload' 绕过 HTTP 缓存，确保新版本缓存拿到的是最新文件
    await cache.addAll([...shellUrls].map(href => new Request(href, { cache: 'reload' })))
    await Promise.all(
      [...urls]
        .filter(href => !shellUrls.has(href))
        .map(href => cache.add(new Request(href, { cache: 'reload' })).catch(error => {
          console.warn('[WebOS] 预缓存失败', href, error)
        }))
    )
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    const stale = keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
    await Promise.all(stale.map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('message', event => {
  const data = event.data
  if (data && data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') {
    return
  }
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) {
    return
  }
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(event))
    return
  }
  event.respondWith(handleAsset(event))
})

// 页面导航（含 iframe）：缓存优先，后台拉取最新 HTML 并更新缓存
async function handleNavigation(event) {
  const request = event.request
  const update = refreshCache(request)
  event.waitUntil(update.catch(() => {}))
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request, { ignoreSearch: true })
  if (cached) {
    return cached
  }
  try {
    return await update
  } catch (error) {
    const shell = await cache.match(SHELL_URL)
    if (shell) {
      return shell
    }
    throw error
  }
}

// 静态资源：缓存优先，后台更新缓存，失败时回退旧缓存
async function handleAsset(event) {
  const request = event.request
  const update = refreshCache(request)
  event.waitUntil(update.catch(() => {}))
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request)
  if (cached) {
    return cached
  }
  try {
    return await update
  } catch (error) {
    const fallback = await cache.match(request, { ignoreSearch: true })
    if (fallback) {
      return fallback
    }
    throw error
  }
}

async function refreshCache(request) {
  const response = await fetch(request, { cache: 'no-store' })
  if (response && response.ok && response.type === 'basic') {
    const cache = await caches.open(CACHE_NAME)
    await cache.put(request, response.clone()).catch(() => {})
  }
  return response
}
