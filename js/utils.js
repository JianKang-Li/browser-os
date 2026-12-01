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
  return function (...args) {
    clearTimeout(timer)
    timer = setTimeout(() => fn.apply(this, args), delay)
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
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
