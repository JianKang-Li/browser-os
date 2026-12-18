document.addEventListener('DOMContentLoaded', () => {
  WebOS.init(ctx => {
    'use strict'

    const MAX_FILE_SIZE = 2 * 1024 * 1024
    const { OPERATION_GROUPS, INDENTS, transform, statistics } = window.TextTools
    const input = $('input')
    const output = $('output')
    const opSelect = $('opSelect')
    const indentSelect = $('indentSelect')
    const fileInput = $('fileInput')
    const errorEl = $('errorStatus')

    const operationIds = new Set()
    const indentOperationIds = new Set()
    for (const group of OPERATION_GROUPS) {
      const optgroup = document.createElement('optgroup')
      optgroup.label = group.title
      for (const item of group.items) {
        operationIds.add(item.id)
        if (item.needsIndent) {
          indentOperationIds.add(item.id)
        }
        const option = document.createElement('option')
        option.value = item.id
        option.textContent = item.label
        optgroup.appendChild(option)
      }
      opSelect.appendChild(optgroup)
    }

    let outputValue = ''
    let currentOp = 'uppercase'
    let currentIndent = '2'

    const draft = ctx.getJSON('draft', null)
    if (draft && typeof draft === 'object') {
      if (typeof draft.input === 'string') {
        input.value = draft.input
      }
      if (operationIds.has(draft.op)) {
        currentOp = draft.op
      }
      if (Object.prototype.hasOwnProperty.call(INDENTS, draft.indent)) {
        currentIndent = String(draft.indent)
      }
    }
    opSelect.value = currentOp
    indentSelect.value = currentIndent

    const saveDraft = debounce(() => {
      ctx.setJSON('draft', { input: input.value, op: currentOp, indent: currentIndent })
    }, 500)

    function updateIndentControl() {
      const visible = indentOperationIds.has(currentOp)
      indentSelect.classList.toggle('hidden', !visible)
      indentSelect.disabled = !visible
    }

    function updateStats() {
      const inStats = statistics(input.value)
      const outStats = statistics(outputValue)
      $('inputStats').textContent = `输入：${inStats.lines} 行 · ${inStats.chars} 字符`
      let outText = `输出：${outStats.lines} 行 · ${outStats.chars} 字符 · ${outStats.bytes} 字节`
      if (outputValue.includes('\r\n')) {
        outText += ' · CRLF 换行'
      }
      $('outputStats').textContent = outText
    }

    function setError(message) {
      errorEl.textContent = message
      errorEl.classList.toggle('hidden', !message)
    }

    function process(options) {
      const notify = Boolean(options && options.notify)
      let next = ''
      let error = ''
      try {
        next = transform(currentOp, input.value, { indent: currentIndent })
      } catch (e) {
        error = e.message || '处理失败'
      }
      outputValue = error ? '' : next
      output.value = outputValue
      setError(error)
      updateStats()
      if (error && notify) {
        ctx.notify(error, 'error')
      }
    }

    let processTimer = null

    function scheduleProcess() {
      if (processTimer !== null) {
        clearTimeout(processTimer)
      }
      processTimer = setTimeout(() => {
        processTimer = null
        process()
      }, 150)
    }

    function cancelScheduledProcess() {
      if (processTimer !== null) {
        clearTimeout(processTimer)
        processTimer = null
      }
    }

    function resetOutput() {
      outputValue = ''
      output.value = ''
      setError('')
      updateStats()
    }

    $('pasteBtn').addEventListener('click', () => {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        ctx.notify('当前浏览器不支持读取剪贴板', 'error')
        return
      }
      navigator.clipboard.readText().then(text => {
        if (!text) {
          ctx.notify('剪贴板为空', 'error')
          return
        }
        cancelScheduledProcess()
        input.value = text
        process()
        saveDraft()
        ctx.notify('已粘贴', 'success')
      }, () => ctx.notify('无法读取剪贴板，请手动粘贴', 'error'))
    })

    $('loadFileBtn').addEventListener('click', () => {
      fileInput.value = ''
      fileInput.click()
    })

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0]
      fileInput.value = ''
      if (!file) {
        return
      }
      if (file.size > MAX_FILE_SIZE) {
        ctx.notify(`文件超过 ${MAX_FILE_SIZE / 1024 / 1024}MB，无法载入`, 'error')
        return
      }
      const reader = new FileReader()
      reader.onerror = () => ctx.notify(`读取文件「${file.name}」失败`, 'error')
      reader.onload = () => {
        cancelScheduledProcess()
        input.value = String(reader.result == null ? '' : reader.result).replace(/^\uFEFF/, '')
        process()
        saveDraft()
        ctx.notify(`已载入 ${file.name}`, 'success')
      }
      reader.readAsText(file, 'utf-8')
    })

    $('copyBtn').addEventListener('click', () => {
      if (!outputValue) {
        ctx.notify('没有可复制的内容', 'error')
        return
      }
      copyText(outputValue).then(ok => {
        ctx.notify(ok ? '已复制到剪贴板' : '复制失败', ok ? 'success' : 'error')
      })
    })

    $('downloadBtn').addEventListener('click', () => {
      if (!outputValue) {
        ctx.notify('没有可下载的内容', 'error')
        return
      }
      downloadFile(`text-tools-${formatStamp(new Date())}.txt`, outputValue)
      ctx.notify('已开始下载', 'success')
    })

    $('swapBtn').addEventListener('click', () => {
      if (!outputValue) {
        ctx.notify('没有可互换的输出', 'error')
        return
      }
      cancelScheduledProcess()
      input.value = outputValue
      resetOutput()
      saveDraft()
      ctx.notify('已互换', 'success')
      input.focus()
    })

    $('clearBtn').addEventListener('click', () => {
      cancelScheduledProcess()
      input.value = ''
      resetOutput()
      saveDraft()
      ctx.notify('已清空', 'success')
    })

    $('clearInputBtn').addEventListener('click', () => {
      cancelScheduledProcess()
      input.value = ''
      process()
      saveDraft()
      input.focus()
    })

    $('clearOutputBtn').addEventListener('click', () => {
      outputValue = ''
      output.value = ''
      updateStats()
    })

    opSelect.addEventListener('change', () => {
      cancelScheduledProcess()
      currentOp = opSelect.value
      updateIndentControl()
      process({ notify: true })
      saveDraft()
    })

    indentSelect.addEventListener('change', () => {
      cancelScheduledProcess()
      currentIndent = indentSelect.value
      process({ notify: true })
      saveDraft()
    })

    input.addEventListener('input', () => {
      saveDraft()
      scheduleProcess()
    })

    input.addEventListener('keydown', event => {
      const ctrl = event.ctrlKey || event.metaKey
      if (ctrl && event.key === 'Enter') {
        event.preventDefault()
        cancelScheduledProcess()
        process({ notify: true })
      }
    })

    window.addEventListener('pagehide', () => saveDraft.flush())

    updateIndentControl()
    process()
  })
})
