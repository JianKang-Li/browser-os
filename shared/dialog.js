(function () {
  const stack = []
  let seq = 0

  function top() {
    return stack[stack.length - 1] || null
  }

  function onKeydown(event) {
    const dialog = top()
    if (!dialog) {
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      dialog.close(dialog.cancelValue)
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      dialog.cycleFocus(event.shiftKey)
      return
    }
    if (event.key === 'Enter' && event.target === dialog.input) {
      // 阻止回车穿透到还原焦点后的输入框
      event.preventDefault()
      event.stopPropagation()
      dialog.submit()
    }
  }

  function open(options) {
    const config = Object.assign({ type: 'alert', title: '', message: '', value: '', placeholder: '' }, options)
    const type = config.type === 'prompt' || config.type === 'confirm' ? config.type : 'alert'
    const title = config.title || '提示'
    const cancelValue = type === 'prompt' ? null : false
    return new Promise(resolve => {
      const mask = document.createElement('div')
      mask.className = 'dialog-mask'
      mask.innerHTML = `
        <div class="dialog" role="dialog" aria-modal="true">
          <div class="dialog-header">
            <span class="dialog-title"></span>
            <button class="dialog-close" type="button" aria-label="关闭">×</button>
          </div>
          <div class="dialog-body">
            <p class="dialog-message"></p>
            <input class="dialog-input" type="text" spellcheck="false">
          </div>
          <div class="dialog-actions">
            <button class="dialog-btn" type="button" data-action="cancel"></button>
            <button class="dialog-btn primary" type="button" data-action="ok"></button>
          </div>
        </div>`
      const messageEl = mask.querySelector('.dialog-message')
      const input = mask.querySelector('.dialog-input')
      const okBtn = mask.querySelector('[data-action="ok"]')
      const cancelBtn = mask.querySelector('[data-action="cancel"]')
      const closeBtn = mask.querySelector('.dialog-close')

      mask.querySelector('.dialog-title').textContent = title
      messageEl.textContent = config.message == null ? '' : String(config.message)
      messageEl.hidden = !messageEl.textContent
      input.hidden = type !== 'prompt'
      if (type === 'prompt') {
        input.id = `dialog-input-${(seq += 1)}`
        input.name = 'dialog-input'
        input.value = config.value == null ? '' : String(config.value)
        input.placeholder = config.placeholder || ''
        input.setAttribute('aria-label', title)
      }
      okBtn.textContent = config.okText || '确定'
      okBtn.classList.toggle('danger', Boolean(config.danger))
      cancelBtn.textContent = config.cancelText || '取消'
      cancelBtn.hidden = type === 'alert'

      function close(value) {
        if (!handle.settled) {
          handle.settled = true
          const index = stack.indexOf(handle)
          if (index >= 0) {
            stack.splice(index, 1)
          }
          mask.remove()
          if (!stack.length) {
            document.removeEventListener('keydown', onKeydown, true)
          }
          if (opener && opener.isConnected && typeof opener.focus === 'function') {
            opener.focus()
          }
          resolve(value)
        }
      }

      function focusables() {
        return Array.from(mask.querySelectorAll('.dialog-input, .dialog-btn, .dialog-close')).filter(el => !el.hidden && el.offsetParent !== null)
      }

      const handle = {
        input,
        cancelValue,
        settled: false,
        close,
        submit() {
          close(type === 'prompt' ? input.value : true)
        },
        cycleFocus(back) {
          const items = focusables()
          if (!items.length) {
            return
          }
          const index = items.indexOf(document.activeElement)
          const next = index < 0 ? 0 : (index + (back ? -1 : 1) + items.length) % items.length
          items[next].focus()
        }
      }

      okBtn.addEventListener('click', () => handle.submit())
      cancelBtn.addEventListener('click', () => close(cancelValue))
      closeBtn.addEventListener('click', () => close(cancelValue))
      mask.addEventListener('mousedown', event => {
        if (event.target === mask) {
          close(cancelValue)
        }
      })

      const opener = document.activeElement
      document.body.appendChild(mask)
      stack.push(handle)
      document.addEventListener('keydown', onKeydown, true)
      if (type === 'prompt') {
        input.focus()
        input.select()
      } else if (config.danger) {
        // 破坏性操作默认聚焦取消，避免回车误删
        cancelBtn.focus()
      } else {
        okBtn.focus()
      }
    })
  }

  window.Dialog = {
    alert(message, options) {
      return open(Object.assign({}, options, { type: 'alert', message }))
    },
    confirm(message, options) {
      return open(Object.assign({}, options, { type: 'confirm', message }))
    },
    prompt(message, value, options) {
      return open(Object.assign({}, options, { type: 'prompt', message, value }))
    },
    isOpen() {
      return stack.length > 0
    }
  }
})()
