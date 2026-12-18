document.addEventListener('DOMContentLoaded', () => {
  WebOS.init(ctx => {
    'use strict'

    const input = $('tsInput')
    const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    const TIMESTAMP_MAX = 8.64e15
    const DATE_RE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,9}))?)?)?(?:\s*(Z|[+-]\d{2}:?\d{2}))?$/i

    const zoneName = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || '本地时区'
      } catch (e) {
        return '本地时区'
      }
    })()

    let lastResult = null
    let clockTimer = null

    function pad3(value) {
      return String(value).padStart(3, '0')
    }

    function formatOffset(date) {
      const offset = -date.getTimezoneOffset()
      const sign = offset >= 0 ? '+' : '-'
      const abs = Math.abs(offset)
      return `UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`
    }

    function formatLocal(date) {
      const time = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ` +
        `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}.${pad3(date.getMilliseconds())}`
      return `${time} ${WEEKDAYS[date.getDay()]}`
    }

    function formatUtc(date) {
      return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ` +
        `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())}.${pad3(date.getUTCMilliseconds())} UTC`
    }

    function formatRelative(targetMs, nowMs) {
      const diff = targetMs - nowMs
      const abs = Math.abs(diff)
      if (abs < 1000) {
        return '刚刚'
      }
      const suffix = diff > 0 ? '后' : '前'
      const seconds = Math.floor(abs / 1000)
      if (seconds < 60) {
        return `${seconds} 秒${suffix}`
      }
      const minutes = Math.floor(seconds / 60)
      if (minutes < 60) {
        return `${minutes} 分钟${suffix}`
      }
      const hours = Math.floor(minutes / 60)
      if (hours < 24) {
        return `${hours} 小时${suffix}`
      }
      const days = Math.floor(hours / 24)
      if (days < 30) {
        return `${days} 天${suffix}`
      }
      const months = Math.floor(days / 30)
      if (months < 12) {
        return `${months} 个月${suffix}`
      }
      return `${Math.floor(days / 365)} 年${suffix}`
    }

    function dateFromParts(year, month, day, hour, minute, second, ms, zone) {
      if (zone) {
        let offsetMinutes = 0
        if (zone !== 'Z' && zone !== 'z') {
          const sign = zone[0] === '-' ? -1 : 1
          const digits = zone.slice(1).replace(':', '')
          const zoneHour = Number(digits.slice(0, 2))
          const zoneMinute = Number(digits.slice(2, 4))
          if (zoneHour > 23 || zoneMinute > 59) {
            throw new Error('时区偏移无效')
          }
          offsetMinutes = sign * (zoneHour * 60 + zoneMinute)
        }
        const date = new Date(0)
        date.setUTCFullYear(year, month - 1, day)
        date.setUTCHours(hour, minute, second, ms)
        const valid = date.getUTCFullYear() === year &&
          date.getUTCMonth() === month - 1 &&
          date.getUTCDate() === day &&
          date.getUTCHours() === hour &&
          date.getUTCMinutes() === minute &&
          date.getUTCSeconds() === second &&
          date.getUTCMilliseconds() === ms
        if (!valid) {
          throw new Error('日期时间不存在或超出有效范围')
        }
        return new Date(date.getTime() - offsetMinutes * 60000)
      }
      const date = new Date(0)
      date.setFullYear(year, month - 1, day)
      date.setHours(hour, minute, second, ms)
      const valid = date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day &&
        date.getHours() === hour &&
        date.getMinutes() === minute &&
        date.getSeconds() === second &&
        date.getMilliseconds() === ms
      if (!valid) {
        throw new Error('日期时间不存在或超出有效范围')
      }
      return date
    }

    function parseDateTime(text) {
      const match = DATE_RE.exec(text)
      if (!match) {
        return null
      }
      const year = Number(match[1])
      const month = Number(match[2])
      const day = Number(match[3])
      const hour = match[4] === undefined ? 0 : Number(match[4])
      const minute = match[5] === undefined ? 0 : Number(match[5])
      const second = match[6] === undefined ? 0 : Number(match[6])
      const ms = match[7] === undefined ? 0 : Number(match[7].padEnd(3, '0').slice(0, 3))
      const zone = match[8] || ''
      if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
        throw new Error('日期时间超出有效范围')
      }
      return dateFromParts(year, month, day, hour, minute, second, ms, zone)
    }

    function parseInput(raw) {
      const text = raw.trim()
      if (!text) {
        return null
      }
      if (/^[+-]?\d+$/.test(text)) {
        const value = Number(text)
        if (!Number.isSafeInteger(value)) {
          throw new Error('时间戳数值过大，超出可转换范围')
        }
        const isMillis = Math.abs(value) >= 1e11
        const ms = isMillis ? value : value * 1000
        if (Math.abs(ms) > TIMESTAMP_MAX) {
          throw new Error('时间戳超出可转换范围')
        }
        const date = new Date(ms)
        if (Number.isNaN(date.getTime())) {
          throw new Error('时间戳超出可转换范围')
        }
        return { date, kind: isMillis ? '毫秒时间戳' : '秒时间戳' }
      }
      const date = parseDateTime(text)
      if (!date) {
        throw new Error('无法识别的格式，请输入 Unix 时间戳或 YYYY-MM-DD HH:mm:ss')
      }
      return { date, kind: '日期时间' }
    }

    function renderResult(options) {
      const notify = Boolean(options && options.notify)
      const text = input.value.trim()
      let result = null
      let error = ''
      try {
        result = parseInput(input.value)
      } catch (e) {
        error = e.message
      }
      lastResult = result
      if (result) {
        const date = result.date
        $('resultKind').textContent = `按${result.kind}解析`
        $('resultEmpty').classList.add('hidden')
        $('resultError').classList.add('hidden')
        $('resultRows').classList.remove('hidden')
        $('resLocal').textContent = formatLocal(date)
        $('resUtc').textContent = formatUtc(date)
        $('resIso').textContent = date.toISOString()
        $('resSeconds').textContent = String(Math.floor(date.getTime() / 1000))
        $('resMillis').textContent = String(date.getTime())
        $('resRelative').textContent = formatRelative(date.getTime(), Date.now())
        $('statusText').textContent = `已按${result.kind}转换`
        return
      }
      lastResult = null
      $('resultKind').textContent = ''
      $('resultRows').classList.add('hidden')
      $('resultError').textContent = error
      $('resultError').classList.toggle('hidden', !error)
      $('resultEmpty').classList.toggle('hidden', Boolean(text))
      $('statusText').textContent = error ? '输入无效，请检查格式' : '请输入时间戳或日期时间'
      if (error && notify) {
        ctx.notify(error, 'error')
      }
    }

    function updateNow() {
      const now = new Date()
      $('nowLocal').textContent = formatLocal(now)
      $('nowSeconds').textContent = String(Math.floor(now.getTime() / 1000))
      $('nowMillis').textContent = String(now.getTime())
      $('nowUtc').textContent = formatUtc(now)
      $('tzLabel').textContent = `${zoneName}（${formatOffset(now)}）`
      $('localZone').textContent = `本地时区：${zoneName}（${formatOffset(now)}）`
      if (lastResult) {
        $('resRelative').textContent = formatRelative(lastResult.date.getTime(), now.getTime())
      }
    }

    function startClock() {
      updateNow()
      if (clockTimer === null) {
        clockTimer = setInterval(updateNow, 1000)
      }
    }

    function stopClock() {
      if (clockTimer !== null) {
        clearInterval(clockTimer)
        clockTimer = null
      }
    }

    const saveDraft = debounce(() => ctx.setJSON('draft', { input: input.value }), 500)
    const renderLater = debounce(() => renderResult(), 150)

    const draft = ctx.getJSON('draft', null)
    if (draft && typeof draft === 'object' && typeof draft.input === 'string') {
      input.value = draft.input
    }

    input.addEventListener('input', () => {
      saveDraft()
      renderLater()
    })

    input.addEventListener('keydown', event => {
      const ctrl = event.ctrlKey || event.metaKey
      if (ctrl && event.key === 'Enter') {
        event.preventDefault()
        renderResult({ notify: true })
      }
    })

    $('nowBtn').addEventListener('click', () => {
      const now = new Date()
      input.value = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ` +
        `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`
      renderResult()
      saveDraft()
      input.focus()
    })

    $('clearBtn').addEventListener('click', () => {
      input.value = ''
      renderResult()
      saveDraft()
      ctx.notify('已清空', 'success')
    })

    document.addEventListener('click', event => {
      const button = event.target.closest('[data-copy-target]')
      if (!button) {
        return
      }
      const target = $(button.dataset.copyTarget)
      const value = target ? target.textContent : ''
      if (!value || value === '—') {
        ctx.notify('暂无可复制的内容', 'error')
        return
      }
      copyText(value).then(ok => {
        ctx.notify(ok ? '已复制' : '复制失败', ok ? 'success' : 'error')
      })
    })

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopClock()
      } else {
        startClock()
      }
    })
    window.addEventListener('pagehide', stopClock)
    window.addEventListener('pagehide', () => saveDraft.flush())

    startClock()
    renderResult()
  })
})
