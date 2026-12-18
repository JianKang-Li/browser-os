const $ = id => document.getElementById(id)

const saveLS = (key, value) => {
  try {
    localStorage.setItem(key, value)
    return true
  } catch (e) {
    return false
  }
}

const loadLS = key => {
  try {
    return localStorage.getItem(key)
  } catch (e) {
    return null
  }
}

const removeLS = key => {
  try {
    localStorage.removeItem(key)
  } catch (e) {}
}

function debounce(fn, delay) {
  let timer = null
  let lastArgs = null
  let lastThis = null
  function invoke() {
    timer = null
    const args = lastArgs
    const context = lastThis
    lastArgs = null
    lastThis = null
    fn.apply(context, args)
  }
  function debounced(...args) {
    lastArgs = args
    lastThis = this
    clearTimeout(timer)
    timer = setTimeout(invoke, delay)
  }
  debounced.cancel = () => {
    clearTimeout(timer)
    timer = null
    lastArgs = null
    lastThis = null
  }
  debounced.flush = () => {
    if (timer === null) {
      return
    }
    clearTimeout(timer)
    invoke()
  }
  return debounced
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function normalizeHttpUrl(url) {
  if (typeof url !== 'string' || !url.trim()) {
    return ''
  }
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : ''
  } catch (e) {
    return ''
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function parseJSON(text, fallback) {
  try {
    const value = JSON.parse(text)
    return value === null || value === undefined ? fallback : value
  } catch (e) {
    return fallback
  }
}

function downloadFile(name, content, type = 'text/plain') {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function pad2(value) {
  return String(value).padStart(2, '0')
}

function formatClock(date, hour12) {
  let hours = date.getHours()
  let suffix = ''
  if (hour12) {
    suffix = hours < 12 ? ' AM' : ' PM'
    hours = hours % 12 || 12
  }
  return `${hour12 ? hours : pad2(hours)}:${pad2(date.getMinutes())}${suffix}`
}

function formatDate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function formatStamp(date) {
  return `${formatDate(date).replace(/-/g, '')}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
}

function fallbackCopyText(text) {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  area.style.left = '-1000px'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch (e) {
    ok = false
  }
  area.remove()
  return ok
}

function copyText(text) {
  const value = String(text)
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(value).then(
      () => true,
      () => fallbackCopyText(value)
    )
  }
  return Promise.resolve(fallbackCopyText(value))
}
