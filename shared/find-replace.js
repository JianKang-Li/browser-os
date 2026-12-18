function createFindReplace(options) {
  const MAX_MATCHES = 10000
  const textarea = options.textarea
  const host = options.host
  const overlay = options.overlay || null
  const onChange = options.onChange || function () {}
  const onReplaceAll = options.onReplaceAll || function () {}

  host.innerHTML = `
    <div class="find-row">
      <input type="text" class="find-input" id="findInput" data-role="find" placeholder="查找" aria-label="查找" spellcheck="false">
      <span class="match-count" data-role="count"></span>
      <button class="find-btn" type="button" data-act="prev" title="上一个 (Shift+Enter)">▲</button>
      <button class="find-btn" type="button" data-act="next" title="下一个 (Enter)">▼</button>
      <button class="find-btn option" type="button" data-act="case" title="区分大小写">Aa</button>
      <button class="find-btn option" type="button" data-act="word" title="全词匹配">Ab</button>
      <button class="find-btn option" type="button" data-act="regex" title="正则表达式">.*</button>
      <button class="find-btn" type="button" data-act="close" title="关闭 (Esc)">✕</button>
    </div>
    <div class="replace-row">
      <input type="text" class="find-input" id="replaceInput" data-role="replace" placeholder="替换" aria-label="替换" spellcheck="false">
      <button class="find-btn" type="button" data-act="replace">替换</button>
      <button class="find-btn" type="button" data-act="replace-all">全部替换</button>
    </div>
  `

  const findInput = host.querySelector('[data-role="find"]')
  const replaceInput = host.querySelector('[data-role="replace"]')
  const countEl = host.querySelector('[data-role="count"]')
  const state = { matches: [], index: -1, caseSensitive: false, wholeWord: false, useRegex: false, truncated: false }

  function isOpen() {
    return host.classList.contains('open')
  }

  function openPanel() {
    host.classList.add('open')
    const selected = textarea.value.substring(textarea.selectionStart, textarea.selectionEnd)
    if (selected && !selected.includes('\n')) {
      findInput.value = selected
    }
    findInput.focus()
    findInput.select()
    perform()
  }

  function closePanel() {
    debouncedPerform.cancel()
    host.classList.remove('open')
    state.matches = []
    state.index = -1
    state.truncated = false
    findInput.classList.remove('error')
    countEl.textContent = ''
    countEl.classList.remove('no-matches')
    if (overlay) {
      overlay.innerHTML = ''
      textarea.classList.remove('highlighted')
    }
    textarea.focus()
  }

  function buildRegex(query) {
    const flags = `${state.caseSensitive ? '' : 'i'}g`
    if (state.useRegex) {
      return new RegExp(query, flags)
    }
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(state.wholeWord ? `\\b${escaped}\\b` : escaped, flags)
  }

  function perform() {
    if (!isOpen()) {
      return
    }
    const query = findInput.value
    state.matches = []
    state.index = -1
    state.truncated = false
    findInput.classList.remove('error')
    if (!query) {
      updateCount()
      renderHighlights()
      return
    }
    let regex
    try {
      regex = buildRegex(query)
    } catch (e) {
      findInput.classList.add('error')
      countEl.textContent = '无效正则'
      countEl.classList.add('no-matches')
      renderHighlights()
      return
    }
    const text = textarea.value
    let match
    let truncated = false
    while ((match = regex.exec(text)) !== null) {
      if (match[0].length === 0) {
        regex.lastIndex += 1
        continue
      }
      state.matches.push({ start: match.index, length: match[0].length })
      if (state.matches.length >= MAX_MATCHES) {
        truncated = regex.exec(text) !== null
        break
      }
    }
    state.truncated = truncated
    if (state.matches.length) {
      state.index = 0
      scrollToCurrent()
    }
    updateCount()
    renderHighlights()
  }

  function updateCount() {
    const total = state.matches.length
    if (!findInput.value) {
      countEl.textContent = ''
      countEl.classList.remove('no-matches')
      return
    }
    if (!total) {
      countEl.textContent = '无结果'
      countEl.classList.add('no-matches')
      return
    }
    countEl.textContent = state.truncated ? `${state.index + 1}/${total}+` : `${state.index + 1}/${total}`
    countEl.classList.remove('no-matches')
  }

  function renderHighlights() {
    if (!overlay) {
      return
    }
    if (!state.matches.length) {
      overlay.innerHTML = ''
      textarea.classList.remove('highlighted')
      return
    }
    const text = textarea.value
    let html = ''
    let last = 0
    for (let i = 0; i < state.matches.length; i += 1) {
      const match = state.matches[i]
      html += escapeHtml(text.slice(last, match.start))
      const cls = i === state.index ? 'current' : ''
      html += `<mark class="${cls}">${escapeHtml(text.slice(match.start, match.start + match.length))}</mark>`
      last = match.start + match.length
    }
    html += `${escapeHtml(text.slice(last))}\n`
    textarea.classList.add('highlighted')
    overlay.innerHTML = html
    overlay.scrollTop = textarea.scrollTop
    overlay.scrollLeft = textarea.scrollLeft
  }

  function scrollToCurrent() {
    const match = state.matches[state.index]
    if (!match) {
      return
    }
    const lineIndex = textarea.value.slice(0, match.start).split('\n').length - 1
    const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 21
    textarea.scrollTop = Math.max(0, lineIndex * lineHeight - textarea.clientHeight / 2 + lineHeight)
    if (overlay) {
      overlay.scrollTop = textarea.scrollTop
      overlay.scrollLeft = textarea.scrollLeft
    } else {
      textarea.setSelectionRange(match.start, match.start + match.length)
    }
  }

  function go(direction) {
    if (!state.matches.length) {
      return
    }
    const total = state.matches.length
    state.index = direction === 'next'
      ? (state.index + 1) % total
      : (state.index - 1 + total) % total
    updateCount()
    renderHighlights()
    scrollToCurrent()
  }

  function fireChange() {
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  }

  function replaceOne() {
    if (state.index < 0 || !state.matches.length) {
      return
    }
    const match = state.matches[state.index]
    const text = textarea.value
    textarea.value = text.slice(0, match.start) + replaceInput.value + text.slice(match.start + match.length)
    fireChange()
    perform()
  }

  function replaceAll() {
    if (!state.matches.length) {
      return
    }
    const total = state.matches.length
    const truncated = state.truncated
    const text = textarea.value
    const replacement = replaceInput.value
    let out = ''
    let last = 0
    for (const match of state.matches) {
      out += text.slice(last, match.start) + replacement
      last = match.start + match.length
    }
    out += text.slice(last)
    textarea.value = out
    fireChange()
    state.matches = []
    state.index = -1
    state.truncated = false
    updateCount()
    renderHighlights()
    onReplaceAll(total, truncated)
  }

  function toggleOption(name, button) {
    state[name] = !state[name]
    button.classList.toggle('active', state[name])
    perform()
  }

  const debouncedPerform = debounce(perform, 120)
  findInput.addEventListener('input', debouncedPerform)
  findInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault()
      go(event.shiftKey ? 'prev' : 'next')
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closePanel()
    }
    event.stopPropagation()
  })
  replaceInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault()
      replaceOne()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closePanel()
    }
    event.stopPropagation()
  })

  host.addEventListener('click', event => {
    const button = event.target.closest('[data-act]')
    if (!button) {
      return
    }
    const act = button.dataset.act
    if (act === 'prev' || act === 'next') {
      go(act)
    } else if (act === 'case') {
      toggleOption('caseSensitive', button)
    } else if (act === 'word') {
      toggleOption('wholeWord', button)
    } else if (act === 'regex') {
      toggleOption('useRegex', button)
    } else if (act === 'close') {
      closePanel()
    } else if (act === 'replace') {
      replaceOne()
    } else if (act === 'replace-all') {
      replaceAll()
    }
  })

  return {
    open: openPanel,
    close: closePanel,
    refresh: () => {
      if (isOpen()) {
        perform()
      }
    },
    isOpen
  }
}
