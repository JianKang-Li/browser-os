/* WebOS 离线缓存：安装时预缓存全部页面资源，运行时缓存按精确 URL 命中 */
const CACHE_VERSION = '2'
const CACHE_NAME = `webos-shell-v${CACHE_VERSION}`
const CACHE_PREFIX = 'webos-shell-'

const PRECACHE = [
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
  './shared/file-manager.js',
  './shared/find-replace.js',
  './apps/notepad/index.html',
  './apps/text-diff/index.html',
  './apps/text-diff/style.css',
  './apps/text-diff/diff-engine.js',
  './apps/text-diff/app.js',
  './apps/js-runner/index.html',
  './apps/base64/index.html',
  './apps/token-quota/index.html',
  './apps/settings/index.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
]

const SHELL_URL = new URL('./index.html', self.registration.scope).href

self.addEventListener('install', event => {
  // cache: 'reload' 绕过 HTTP 缓存，确保新版本缓存拿到的是最新文件
  const requests = PRECACHE.map(path => new Request(new URL(path, self.registration.scope).href, { cache: 'reload' }))
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(requests))
  )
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
    event.respondWith(handleNavigation(request))
    return
  }
  event.respondWith(handleAsset(request))
})

// 页面导航（含 iframe）：优先联网拿新 HTML，断网时回退缓存与外壳入口
async function handleNavigation(request) {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {})
    }
    return response
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true })
    if (cached) {
      return cached
    }
    const shell = await cache.match(SHELL_URL)
    if (shell) {
      return shell
    }
    throw error
  }
}

// 静态资源：先命中缓存（?v= 变化的资源自然回源），缓存优先保证离线可用
async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request)
  if (cached) {
    return cached
  }
  try {
    const response = await fetch(request)
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).catch(() => {})
    }
    return response
  } catch (error) {
    const fallback = await cache.match(request, { ignoreSearch: true })
    if (fallback) {
      return fallback
    }
    throw error
  }
}
