document.addEventListener('DOMContentLoaded', () => {
  WebOS.init(ctx => {
    'use strict'

    const { diffLines, splitLines } = window.TextDiff
    const MAX_FILE_SIZE = 2 * 1024 * 1024
    const MIN_INPUT_HEIGHT = 86
    const MIN_RESULT_HEIGHT = 110
    const LIVE_DELAY = 180

    const leftInput = $('leftInput')
    const rightInput = $('rightInput')
    const viewport = $('diffViewport')
    const diffRows = $('diffRows')
    const diffTable = $('diffTable')
    const diffColHead = $('diffColHead')
    const emptyState = $('emptyState')
    const inputsPane = $('inputsPane')
    const resizer = $('resizer')
    const toolbarEl = document.querySelector('.diff-toolbar')
    const statusEl = document.querySelector('.diff-statusbar')

    const saved = ctx.getJSON('draft', null)
    const savedDraft = saved && typeof saved === 'object' ? saved : {}
    const savedOptions = savedDraft.options && typeof savedDraft.options === 'object' ? savedDraft.options : {}

    const state = {
      ignoreWhitespace: Boolean(savedOptions.ignoreWhitespace),
      ignoreCase: Boolean(savedOptions.ignoreCase),
      onlyDiff: Boolean(savedOptions.onlyDiff),
      leftName: typeof savedDraft.leftName === 'string' ? savedDraft.leftName : '',
      rightName: typeof savedDraft.rightName === 'string' ? savedDraft.rightName : '',
      inputHeight: typeof savedDraft.inputHeight === 'number' && Number.isFinite(savedDraft.inputHeight)
        ? savedDraft.inputHeight
        : null,
      result: null,
      currentHunk: -1
    }

    if (typeof savedDraft.left === 'string') {
      leftInput.value = savedDraft.left
    }
    if (typeof savedDraft.right === 'string') {
      rightInput.value = savedDraft.right
    }

    let compareTimer = null

    function buildDraft() {
      return {
        version: 1,
        left: leftInput.value,
        right: rightInput.value,
        leftName: state.leftName,
        rightName: state.rightName,
        inputHeight: state.inputHeight,
        options: {
          ignoreWhitespace: state.ignoreWhitespace,
          ignoreCase: state.ignoreCase,
          onlyDiff: state.onlyDiff
        }
      }
    }

    function persistDraft() {
      ctx.setJSON('draft', buildDraft())
    }

    const saveDraft = debounce(persistDraft, 300)

    function getOptions() {
      return {
        ignoreWhitespace: state.ignoreWhitespace,
        ignoreCase: state.ignoreCase
      }
    }

    function cancelScheduledCompare() {
      if (compareTimer !== null) {
        clearTimeout(compareTimer)
        compareTimer = null
      }
    }

    function scheduleCompare() {
      cancelScheduledCompare()
      compareTimer = setTimeout(() => {
        compareTimer = null
        compareNow({ keepScroll: true })
      }, LIVE_DELAY)
    }

    function updateMeta(side) {
      const input = side === 'left' ? leftInput : rightInput
      const meta = side === 'left' ? $('leftMeta') : $('rightMeta')
      const lines = splitLines(input.value).length
      meta.textContent = `${lines} 行 · ${input.value.length} 字符`
    }

    function updateFileName(side) {
      const name = side === 'left' ? state.leftName : state.rightName
      const label = side === 'left' ? $('leftName') : $('rightName')
      label.textContent = name
      label.title = name
      label.hidden = !name
    }

    function updateOptionButtons() {
      const pairs = [
        ['ignoreWsBtn', state.ignoreWhitespace],
        ['ignoreCaseBtn', state.ignoreCase],
        ['onlyDiffBtn', state.onlyDiff]
      ]
      for (const [id, active] of pairs) {
        const button = $(id)
        button.classList.toggle('toggled', active)
        button.setAttribute('aria-pressed', String(active))
      }
    }

    function updateModeStatus() {
      let text = '精确匹配'
      if (state.ignoreWhitespace && state.ignoreCase) {
        text = '忽略空白与大小写'
      } else if (state.ignoreWhitespace) {
        text = '忽略空白'
      } else if (state.ignoreCase) {
        text = '忽略大小写'
      }
      $('modeStatus').textContent = text
    }

    function updateBadges(stats) {
      const items = [
        ['addBadge', `+${stats.added} 新增`, stats.added],
        ['removeBadge', `-${stats.removed} 删除`, stats.removed],
        ['modifyBadge', `~${stats.modified} 修改`, stats.modified]
      ]
      for (const [id, text, count] of items) {
        const badge = $(id)
        badge.textContent = text
        badge.classList.toggle('is-zero', count === 0)
      }
    }

    function updateResultStatus(stats) {
      const el = $('resultStatus')
      if (leftInput.value === '' && rightInput.value === '') {
        el.textContent = '输入两侧文本后自动比较'
      } else if (stats.hunks === 0) {
        el.textContent = `两侧文本完全一致 · 共 ${stats.unchanged} 行`
      } else {
        const rowCount = state.result ? state.result.rows.length : 0
        el.textContent = `共对齐 ${rowCount} 行 · 发现 ${stats.hunks} 处差异`
      }
      el.title = el.textContent
    }

    function appendSegments(container, segments) {
      for (const segment of segments) {
        if (!segment.text) {
          continue
        }
        if (segment.type === 'equal') {
          container.appendChild(document.createTextNode(segment.text))
        } else {
          const isRemoved = segment.type === 'removed'
          const mark = document.createElement(isRemoved ? 'del' : 'ins')
          mark.className = 'diff-inline ' + (isRemoved ? 'diff-inline-del' : 'diff-inline-add')
          mark.textContent = segment.text
          container.appendChild(mark)
        }
      }
    }

    function createCell(row, side) {
      const line = side === 'left' ? row.left : row.right
      const sideClass = side === 'left' ? 'diff-left' : 'diff-right'
      if (!line) {
        const empty = document.createElement('div')
        empty.className = `diff-side ${sideClass} is-empty`
        empty.setAttribute('aria-hidden', 'true')
        return empty
      }

      const cell = document.createElement('div')
      cell.className = `diff-side ${sideClass}` + (row.type === 'equal' ? '' : ' changed')
      cell.setAttribute('role', 'cell')

      const gutter = document.createElement('span')
      gutter.className = 'diff-gutter'
      gutter.textContent = String(line.number)
      gutter.setAttribute('aria-hidden', 'true')

      const code = document.createElement('span')
      code.className = 'diff-code'
      const segments = side === 'left' ? row.leftSegments : row.rightSegments
      if (row.type === 'modified' && segments) {
        appendSegments(code, segments)
      } else {
        code.textContent = line.text
      }

      cell.append(gutter, code)
      return cell
    }

    function createRow(row) {
      const rowEl = document.createElement('div')
      rowEl.className = `diff-row diff-${row.type}` + (row.type === 'equal' ? '' : ' changed')
      rowEl.setAttribute('role', 'row')
      if (row.hunk !== null && row.hunk !== undefined) {
        rowEl.dataset.hunk = String(row.hunk)
      }
      rowEl.append(createCell(row, 'left'), createCell(row, 'right'))
      return rowEl
    }

    function showEmptyState(title, description) {
      diffRows.textContent = ''
      diffTable.hidden = true
      diffColHead.hidden = true
      $('emptyTitle').textContent = title
      $('emptyDesc').textContent = description
      emptyState.hidden = false
    }

    function updateNav() {
      const total = state.result ? state.result.stats.hunks : 0
      $('diffPosition').textContent = `${total ? state.currentHunk + 1 : 0} / ${total}`
      $('prevDiffBtn').disabled = total === 0
      $('nextDiffBtn').disabled = total === 0
    }

    function applyCurrentHunk(scrollToTarget) {
      const rowsEl = $('diffRows')
      for (const el of rowsEl.querySelectorAll('.diff-row.current')) {
        el.classList.remove('current')
      }
      if (state.currentHunk >= 0) {
        for (const el of rowsEl.querySelectorAll(`.diff-row[data-hunk="${state.currentHunk}"]`)) {
          el.classList.add('current')
        }
      }
      updateNav()
      if (!scrollToTarget || state.currentHunk < 0) {
        return
      }
      const target = rowsEl.querySelector(`.diff-row[data-hunk="${state.currentHunk}"]`)
      if (!target) {
        return
      }
      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: reduceMotion ? 'auto' : 'smooth'
      })
    }

    function goToHunk(step) {
      const total = state.result ? state.result.stats.hunks : 0
      if (!total) {
        return
      }
      if (state.currentHunk < 0) {
        state.currentHunk = step > 0 ? 0 : total - 1
      } else {
        state.currentHunk = (state.currentHunk + step + total) % total
      }
      applyCurrentHunk(true)
    }

    function renderResult(result, options) {
      const keepScroll = !options || options.keepScroll !== false
      const previousScroll = viewport.scrollTop
      state.result = result
      state.currentHunk = -1
      const stats = result.stats
      updateBadges(stats)

      const leftEmpty = leftInput.value === ''
      const rightEmpty = rightInput.value === ''
      const bothEmpty = leftEmpty && rightEmpty
      $('sameBadge').hidden = !(!bothEmpty && stats.hunks === 0)
      updateResultStatus(stats)

      if (bothEmpty) {
        showEmptyState(
          '输入文本开始比较',
          '在左右两侧输入或粘贴文本，差异会自动按行对齐并高亮显示；也可以载入本地文本文件。'
        )
        applyCurrentHunk(false)
        viewport.scrollTop = 0
        return
      }

      if (stats.hunks === 0 && state.onlyDiff) {
        showEmptyState(
          '两侧文本完全一致',
          '已开启「仅显示差异」，因此没有可显示的差异行。关闭后可查看完整内容。'
        )
        applyCurrentHunk(false)
        viewport.scrollTop = 0
        return
      }

      const fragment = document.createDocumentFragment()
      let visibleRows = 0
      for (const row of result.rows) {
        if (state.onlyDiff && row.type === 'equal') {
          continue
        }
        fragment.appendChild(createRow(row))
        visibleRows += 1
      }

      if (visibleRows === 0) {
        showEmptyState('没有可显示的内容', '当前结果中没有可显示的差异行。')
      } else {
        diffRows.textContent = ''
        diffRows.appendChild(fragment)
        diffTable.hidden = false
        diffColHead.hidden = false
        emptyState.hidden = true
      }

      applyCurrentHunk(false)
      if (keepScroll) {
        viewport.scrollTop = Math.min(previousScroll, Math.max(0, viewport.scrollHeight - viewport.clientHeight))
      } else {
        viewport.scrollTop = 0
      }
    }

    function compareNow(options) {
      const result = diffLines(leftInput.value, rightInput.value, getOptions())
      renderResult(result, options)
      return result
    }

    function runManualCompare() {
      cancelScheduledCompare()
      if (leftInput.value === '' && rightInput.value === '') {
        ctx.notify('请输入需要比较的文本', 'error')
        leftInput.focus()
        return
      }
      const result = compareNow({ keepScroll: false })
      if (result.stats.hunks === 0) {
        ctx.notify('两侧文本完全相同', 'success')
      } else {
        ctx.notify(`比较完成，发现 ${result.stats.hunks} 处差异`, 'success')
      }
    }

    function onInput(side) {
      updateMeta(side)
      scheduleCompare()
      saveDraft()
    }

    function onOptionChanged() {
      cancelScheduledCompare()
      updateOptionButtons()
      updateModeStatus()
      compareNow({ keepScroll: true })
      saveDraft()
    }

    function swapSides() {
      cancelScheduledCompare()
      const text = leftInput.value
      leftInput.value = rightInput.value
      rightInput.value = text
      const name = state.leftName
      state.leftName = state.rightName
      state.rightName = name
      updateMeta('left')
      updateMeta('right')
      updateFileName('left')
      updateFileName('right')
      compareNow({ keepScroll: false })
      saveDraft()
      ctx.notify('已交换两侧文本', 'success')
    }

    function clearSide(side, focus) {
      cancelScheduledCompare()
      if (side === 'left') {
        leftInput.value = ''
        state.leftName = ''
      } else {
        rightInput.value = ''
        state.rightName = ''
      }
      updateMeta(side)
      updateFileName(side)
      compareNow({ keepScroll: false })
      if (focus) {
        (side === 'left' ? leftInput : rightInput).focus()
      }
      saveDraft()
    }

    function clearAll() {
      cancelScheduledCompare()
      leftInput.value = ''
      rightInput.value = ''
      state.leftName = ''
      state.rightName = ''
      updateMeta('left')
      updateMeta('right')
      updateFileName('left')
      updateFileName('right')
      compareNow({ keepScroll: false })
      saveDraft()
      leftInput.focus()
      ctx.notify('已清空两侧文本', 'success')
    }

    function loadFile(file, side) {
      if (!file) {
        return
      }
      if (file.size > MAX_FILE_SIZE) {
        ctx.notify(`文件「${file.name}」超过 2MB，无法载入`, 'error')
        return
      }
      const reader = new FileReader()
      reader.onerror = () => ctx.notify(`读取文件「${file.name}」失败`, 'error')
      reader.onload = () => {
        const text = String(reader.result == null ? '' : reader.result).replace(/^\uFEFF/, '')
        if (side === 'left') {
          leftInput.value = text
          state.leftName = file.name
        } else {
          rightInput.value = text
          state.rightName = file.name
        }
        updateMeta(side)
        updateFileName(side)
        cancelScheduledCompare()
        compareNow({ keepScroll: false })
        saveDraft()
        ctx.notify(`已载入 ${file.name}`, 'success')
      }
      reader.readAsText(file, 'utf-8')
    }

    function clampInputHeight(height) {
      const chrome = toolbarEl.offsetHeight + statusEl.offsetHeight + resizer.offsetHeight
      const available = window.innerHeight - chrome
      const max = Math.max(MIN_INPUT_HEIGHT, available - MIN_RESULT_HEIGHT)
      return Math.round(clamp(height, MIN_INPUT_HEIGHT, max))
    }

    function updateResizerAria(height) {
      const chrome = toolbarEl.offsetHeight + statusEl.offsetHeight + resizer.offsetHeight
      const max = Math.max(MIN_INPUT_HEIGHT, window.innerHeight - chrome - MIN_RESULT_HEIGHT)
      resizer.setAttribute('aria-valuemin', String(MIN_INPUT_HEIGHT))
      resizer.setAttribute('aria-valuemax', String(max))
      resizer.setAttribute('aria-valuenow', String(Math.round(height)))
    }

    function applyInputHeight(height) {
      const clamped = clampInputHeight(height)
      inputsPane.style.height = `${clamped}px`
      updateResizerAria(clamped)
      return clamped
    }

    function setInputHeight(height, persist) {
      state.inputHeight = Math.round(height)
      applyInputHeight(state.inputHeight)
      if (persist) {
        saveDraft()
      }
    }

    // ===== 事件绑定 =====
    leftInput.addEventListener('input', () => onInput('left'))
    rightInput.addEventListener('input', () => onInput('right'))

    $('compareBtn').addEventListener('click', runManualCompare)
    $('swapBtn').addEventListener('click', swapSides)
    $('clearBtn').addEventListener('click', clearAll)
    $('clearLeftBtn').addEventListener('click', () => clearSide('left', true))
    $('clearRightBtn').addEventListener('click', () => clearSide('right', true))

    $('ignoreWsBtn').addEventListener('click', () => {
      state.ignoreWhitespace = !state.ignoreWhitespace
      onOptionChanged()
    })
    $('ignoreCaseBtn').addEventListener('click', () => {
      state.ignoreCase = !state.ignoreCase
      onOptionChanged()
    })
    $('onlyDiffBtn').addEventListener('click', () => {
      state.onlyDiff = !state.onlyDiff
      onOptionChanged()
    })

    $('prevDiffBtn').addEventListener('click', () => goToHunk(-1))
    $('nextDiffBtn').addEventListener('click', () => goToHunk(1))

    const fileBindings = [
      ['left', 'loadLeftBtn', 'leftFile'],
      ['right', 'loadRightBtn', 'rightFile']
    ]
    for (const [side, buttonId, inputId] of fileBindings) {
      const fileInput = $(inputId)
      $(buttonId).addEventListener('click', () => {
        fileInput.value = ''
        fileInput.click()
      })
      fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0]
        fileInput.value = ''
        if (file) {
          loadFile(file, side)
        }
      })
    }

    resizer.addEventListener('pointerdown', event => {
      if (event.button !== 0) {
        return
      }
      event.preventDefault()
      const startY = event.clientY
      const startHeight = inputsPane.getBoundingClientRect().height
      let latest = startHeight
      if (resizer.setPointerCapture) {
        try {
          resizer.setPointerCapture(event.pointerId)
        } catch (e) {}
      }
      resizer.classList.add('dragging')
      document.body.classList.add('is-resizing')

      const onMove = moveEvent => {
        latest = clampInputHeight(startHeight + moveEvent.clientY - startY)
        inputsPane.style.height = `${latest}px`
        updateResizerAria(latest)
      }
      const finish = endEvent => {
        resizer.classList.remove('dragging')
        document.body.classList.remove('is-resizing')
        resizer.removeEventListener('pointermove', onMove)
        resizer.removeEventListener('pointerup', finish)
        resizer.removeEventListener('pointercancel', finish)
        if (resizer.releasePointerCapture && endEvent && endEvent.pointerId !== undefined) {
          try {
            if (!resizer.hasPointerCapture || resizer.hasPointerCapture(endEvent.pointerId)) {
              resizer.releasePointerCapture(endEvent.pointerId)
            }
          } catch (e) {}
        }
        state.inputHeight = latest
        applyInputHeight(latest)
        saveDraft()
      }
      resizer.addEventListener('pointermove', onMove)
      resizer.addEventListener('pointerup', finish)
      resizer.addEventListener('pointercancel', finish)
    })

    resizer.addEventListener('keydown', event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
        return
      }
      event.preventDefault()
      const current = inputsPane.getBoundingClientRect().height
      const delta = event.key === 'ArrowDown' ? 24 : -24
      setInputHeight(current + delta, true)
    })

    window.addEventListener('resize', () => {
      if (state.inputHeight !== null) {
        applyInputHeight(state.inputHeight)
      } else {
        updateResizerAria(inputsPane.getBoundingClientRect().height)
      }
    })

    document.addEventListener('keydown', event => {
      const ctrl = event.ctrlKey || event.metaKey
      if (ctrl && event.key === 'Enter') {
        event.preventDefault()
        runManualCompare()
        return
      }
      if (event.altKey && !ctrl && !event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault()
        goToHunk(event.key === 'ArrowDown' ? 1 : -1)
      }
    })

    window.addEventListener('pagehide', persistDraft)

    // ===== 初始化 =====
    updateMeta('left')
    updateMeta('right')
    updateFileName('left')
    updateFileName('right')
    updateOptionButtons()
    updateModeStatus()
    if (state.inputHeight !== null) {
      applyInputHeight(state.inputHeight)
    } else {
      updateResizerAria(inputsPane.getBoundingClientRect().height)
    }
    compareNow({ keepScroll: false })
  })
})
