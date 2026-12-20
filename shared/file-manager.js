(function () {
  const MAX_SIZE = 1024 * 1024
  const ILLEGAL = /[\\/:*?"<>|]/g
  let openMask = null

  function cleanName(name, suffix) {
    const base = String(name == null ? '' : name).replace(ILLEGAL, '_').trim().slice(0, 60)
    if (!base) {
      return ''
    }
    return base.includes('.') ? base : `${base}${suffix}`
  }

  function sizeText(length) {
    return length >= 1024 ? `${(length / 1024).toFixed(1)} KB` : `${length} B`
  }

  function stampText(timestamp) {
    const date = new Date(timestamp)
    return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  }

  const STORAGE_KEY = 'webos:files'
  const SETTINGS_FILE_ID = 'webos:settings'
  const SETTINGS_FILE_NAME = '设置.json'

  function isSettingsFile(value) {
    const id = typeof value === 'string' ? value : value && value.id
    return id === SETTINGS_FILE_ID
  }

  // 系统设置文件是 webos:settings 的虚拟映射（写入时直接更新设置），不占用文件库数组
  function settingsFile() {
    const api = window.SettingsStore
    return api && typeof api.file === 'function' ? api.file() : null
  }

  function create(suffix = '') {
    const key = STORAGE_KEY

    const read = () => {
      const list = parseJSON(loadLS(key), [])
      if (!Array.isArray(list)) {
        return []
      }
      return list.filter(file => file && typeof file.id === 'string' && typeof file.name === 'string' && typeof file.content === 'string')
    }

    const reject = error => ({ ok: false, error })

    const commit = (files, file) => {
      if (!saveLS(key, JSON.stringify(files))) {
        return reject('浏览器存储空间不足，保存失败')
      }
      return { ok: true, file }
    }

    const checkName = (files, name, ignoreId) => {
      const finalName = cleanName(name, suffix)
      if (!finalName) {
        return { error: '文件名不能为空' }
      }
      if (finalName.toLowerCase() === SETTINGS_FILE_NAME.toLowerCase()) {
        return { error: `文件名「${SETTINGS_FILE_NAME}」由系统保留，请更换名称` }
      }
      const duplicated = files.some(file => file.id !== ignoreId && file.name.toLowerCase() === finalName.toLowerCase())
      if (duplicated) {
        return { error: `已存在同名文件：${finalName}` }
      }
      return { name: finalName }
    }

    const checkSize = content => content.length > MAX_SIZE

    return {
      list() {
        const files = read().sort((a, b) => b.updatedAt - a.updatedAt)
        const system = settingsFile()
        return system ? [system, ...files] : files
      },
      get(id) {
        if (isSettingsFile(id)) {
          return settingsFile()
        }
        return read().find(file => file.id === id) || null
      },
      create(name, content) {
        if (checkSize(content)) {
          return reject('单个文件超过 1MB，无法保存到浏览器')
        }
        const files = read()
        const checked = checkName(files, name)
        if (checked.error) {
          return reject(checked.error)
        }
        const now = Date.now()
        const file = {
          id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          name: checked.name,
          content,
          createdAt: now,
          updatedAt: now
        }
        files.push(file)
        return commit(files, file)
      },
      save(id, content) {
        if (checkSize(content)) {
          return reject('单个文件超过 1MB，无法保存到浏览器')
        }
        if (isSettingsFile(id)) {
          const api = window.SettingsStore
          if (!api) {
            return reject('设置存储模块不可用')
          }
          const result = api.saveText(content)
          if (!result.ok) {
            return reject(result.error)
          }
          return { ok: true, file: api.file() }
        }
        const files = read()
        const file = files.find(item => item.id === id)
        if (!file) {
          return reject('文件不存在')
        }
        file.content = content
        file.updatedAt = Date.now()
        return commit(files, file)
      },
      rename(id, name) {
        if (isSettingsFile(id)) {
          return reject('系统设置文件不支持重命名')
        }
        const files = read()
        const file = files.find(item => item.id === id)
        if (!file) {
          return reject('文件不存在')
        }
        const checked = checkName(files, name, id)
        if (checked.error) {
          return reject(checked.error)
        }
        file.name = checked.name
        file.updatedAt = Date.now()
        return commit(files, file)
      },
      remove(id) {
        if (isSettingsFile(id)) {
          return false
        }
        return saveLS(key, JSON.stringify(read().filter(file => file.id !== id)))
      }
    }
  }

  function openPicker(options) {
    if (openMask) {
      return
    }
    const { store, currentId, onOpen, onChange, onImport } = options
    const mask = document.createElement('div')
    mask.className = 'modal-mask'
    mask.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-label="打开文件" tabindex="-1">
        <div class="modal-header">
          <span>打开文件</span>
          <button class="modal-close" type="button" aria-label="关闭">×</button>
        </div>
        <div class="file-list"></div>
        <div class="modal-footer">
          ${onImport ? '<button class="toolbar-btn" type="button" data-action="import">从本地文件打开…</button>' : ''}
          <span class="hint"></span>
        </div>
      </div>`
    const modal = mask.querySelector('.modal')
    const listEl = mask.querySelector('.file-list')
    const hint = mask.querySelector('.hint')

    const setHint = (text, error) => {
      hint.textContent = text || ''
      hint.classList.toggle('error', Boolean(error))
    }

    const close = () => {
      if (!openMask) {
        return
      }
      openMask = null
      document.removeEventListener('keydown', onKey, true)
      mask.remove()
    }

    function onKey(event) {
      if (event.key !== 'Escape') {
        return
      }
      if (Dialog.isOpen()) {
        return
      }
      if (event.target instanceof HTMLElement && event.target.classList.contains('file-rename')) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      close()
    }

    async function openFile(file) {
      if ((await onOpen(file)) === false) {
        return
      }
      close()
    }

    function startRename(row, file) {
      if (isSettingsFile(file)) {
        return
      }
      const nameEl = row.querySelector('.file-name')
      if (!nameEl) {
        return
      }
      const input = document.createElement('input')
      input.className = 'file-rename'
      input.value = file.name
      input.setAttribute('aria-label', '文件名')
      nameEl.replaceWith(input)
      input.focus()
      input.select()
      let done = false
      const finish = submit => {
        if (done) {
          return
        }
        done = true
        if (!submit) {
          render()
          return
        }
        const result = store.rename(file.id, input.value)
        if (result.ok && onChange) {
          onChange()
        }
        render()
        if (!result.ok) {
          setHint(result.error, true)
        }
      }
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(true)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          finish(false)
        }
      })
      input.addEventListener('blur', () => finish(true))
    }

    async function removeFile(file) {
      if (isSettingsFile(file)) {
        return
      }
      const confirmed = await Dialog.confirm(`确定删除文件「${file.name}」吗？`, { title: '删除文件', okText: '删除', danger: true })
      if (!confirmed) {
        return
      }
      const removed = store.remove(file.id)
      if (removed && onChange) {
        onChange()
      }
      render()
      if (!removed) {
        setHint('删除失败，浏览器存储不可用', true)
      }
    }

    function renderRow(file) {
      const row = document.createElement('div')
      row.className = 'file-row'
      row.classList.toggle('active', file.id === currentId)

      const name = document.createElement('div')
      name.className = 'file-name'
      name.textContent = file.name
      name.title = file.name
      const nameWrap = document.createElement('div')
      nameWrap.className = 'file-name-wrap'
      nameWrap.appendChild(name)
      if (isSettingsFile(file)) {
        const badge = document.createElement('span')
        badge.className = 'file-badge'
        badge.textContent = '系统'
        badge.title = '系统设置文件：保存修改即更新系统设置'
        nameWrap.appendChild(badge)
      }

      const meta = document.createElement('div')
      meta.className = 'file-meta'
      meta.textContent = `${stampText(file.updatedAt)} · ${sizeText(file.content.length)}`

      const actions = document.createElement('div')
      actions.className = 'file-actions'
      const buttons = isSettingsFile(file)
        ? [['打开', () => openFile(file)]]
        : [
            ['打开', () => openFile(file)],
            ['重命名', () => startRename(row, file)],
            ['删除', () => removeFile(file)]
          ]
      for (const [label, handler] of buttons) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = label
        button.addEventListener('click', handler)
        actions.appendChild(button)
      }

      row.append(nameWrap, meta, actions)
      row.addEventListener('dblclick', () => openFile(file))
      return row
    }

    function render() {
      const files = store.list()
      listEl.textContent = ''
      if (!files.length) {
        const empty = document.createElement('div')
        empty.className = 'file-empty'
        empty.textContent = '还没有保存的文件，用记事本或代码运行器的「保存」「另存为」创建'
        listEl.appendChild(empty)
      } else {
        for (const file of files) {
          listEl.appendChild(renderRow(file))
        }
      }
      setHint(`共 ${files.length} 个文件`)
    }

    mask.addEventListener('mousedown', event => {
      if (event.target === mask) {
        close()
      }
    })
    mask.querySelector('.modal-close').addEventListener('click', close)
    if (onImport) {
      mask.querySelector('[data-action="import"]').addEventListener('click', () => {
        close()
        onImport()
      })
    }

    render()
    document.body.appendChild(mask)
    openMask = mask
    document.addEventListener('keydown', onKey, true)
    modal.focus()
  }

  window.FileStore = {
    MAX_SIZE,
    SETTINGS_FILE_ID,
    SETTINGS_FILE_NAME,
    cleanName,
    create,
    openPicker,
    isSettingsFile,
    isOpen() {
      return Boolean(openMask)
    }
  }
})()
