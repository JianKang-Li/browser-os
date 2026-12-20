document.addEventListener('DOMContentLoaded', () => {
  WebOS.init(ctx => {
    'use strict'

    const { formatBytes, utf8Bytes, summarizeLocations, storageFromEstimate, fileTypeInfo, formatDateTime } = window.StorageUtils
    const store = FileStore.create()
    const PREVIEW_LIMIT = 6000

    const ICONS = {
      settings: '<svg viewBox="0 0 24 24"><path d="M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z"/></svg>',
      text: '<svg viewBox="0 0 24 24"><path d="M13,9V3.5L18.5,9M6,2H14L20,8V20A2,2 0 0,1 18,22H6C4.89,22 4,21.1 4,20V4C4,2.89 4.89,2 6,2M8,13H16V15H8V13M8,17H16V19H8V17Z"/></svg>',
      code: '<svg viewBox="0 0 24 24"><path d="M14.6,16.6L19.2,12L14.6,7.4L16,6L22,12L16,18L14.6,16.6M9.4,16.6L4.8,12L9.4,7.4L8,6L2,12L8,18L9.4,16.6Z"/></svg>',
      file: '<svg viewBox="0 0 24 24"><path d="M13,9V3.5L18.5,9M6,2H14L20,8V20A2,2 0 0,1 18,22H6C4.89,22 4,21.1 4,20V4C4,2.89 4.89,2 6,2Z"/></svg>'
    }

    const state = {
      files: [],
      selectedId: null,
      filter: 'all',
      query: '',
      summary: summarizeLocations([]),
      localAvailable: true,
      estimate: { supported: false, usage: 0, quota: 0, remaining: 0, ratio: 0 },
      estimateLoading: true,
      estimateError: ''
    }

    let storageToken = 0
    let menuOpen = false
    let detailsOpen = false
    let detailsMask = null
    let detailsKeyHandler = null
    let detailsReturnFocus = null

    const els = {
      fileList: $('fileList'),
      emptyState: $('emptyState'),
      emptyTitle: $('emptyTitle'),
      emptyDesc: $('emptyDesc'),
      navFilter: $('navFilter'),
      countAll: $('countAll'),
      countSystem: $('countSystem'),
      countLibrary: $('countLibrary'),
      usedValue: $('usedValue'),
      usedSub: $('usedSub'),
      remainingValue: $('remainingValue'),
      remainingSub: $('remainingSub'),
      estimateBadge: $('estimateBadge'),
      estimateDetail: $('estimateDetail'),
      storageMeter: $('storageMeter'),
      storageMeterFill: $('storageMeterFill'),
      breakdown: $('breakdown'),
      statusCount: $('statusCount'),
      statusSelected: $('statusSelected'),
      statusStorage: $('statusStorage'),
      contextMenu: $('contextMenu'),
      searchInput: $('searchInput'),
      refreshStorageBtn: $('refreshStorageBtn'),
      openBtn: $('openBtn'),
      detailsBtn: $('detailsBtn'),
      downloadBtn: $('downloadBtn'),
      renameBtn: $('renameBtn'),
      deleteBtn: $('deleteBtn'),
      refreshBtn: $('refreshBtn')
    }

    function defaultAppFor(file) {
      if (file.system) {
        return 'notepad'
      }
      return /\.js$/i.test(file.name) ? 'js-runner' : 'notepad'
    }

    function openFileIn(file, appId) {
      if (!file) {
        return
      }
      ctx.openFile(file.id, file.system ? 'notepad' : appId)
    }

    function openDefaultFile(file) {
      if (!file) {
        return
      }
      openFileIn(file, defaultAppFor(file))
    }

    function getSelectedFile() {
      return state.files.find(file => file.id === state.selectedId) || null
    }

    function getVisibleFiles() {
      const query = state.query.trim().toLowerCase()
      return state.files.filter(file => {
        if (state.filter === 'system' && !file.system) {
          return false
        }
        if (state.filter === 'library' && file.system) {
          return false
        }
        if (query && !file.name.toLowerCase().includes(query)) {
          return false
        }
        return true
      })
    }

    function selectFile(id, options = {}) {
      state.selectedId = id
      updateSelectionUi()
      if (options.focusList) {
        els.fileList.focus({ preventScroll: true })
      }
    }

    function updateSelectionUi() {
      const selected = getSelectedFile()
      for (const row of els.fileList.children) {
        const active = row.dataset.id === state.selectedId
        row.classList.toggle('selected', active)
        row.setAttribute('aria-selected', active ? 'true' : 'false')
      }
      const protectedFile = Boolean(selected && selected.system)
      els.openBtn.disabled = !selected
      els.detailsBtn.disabled = !selected
      els.downloadBtn.disabled = !selected
      els.renameBtn.disabled = !selected || protectedFile
      els.deleteBtn.disabled = !selected || protectedFile
      els.renameBtn.title = protectedFile ? '系统设置文件不支持重命名' : '重命名选中的文件（F2）'
      els.deleteBtn.title = protectedFile ? '系统设置文件不支持删除，可在右键菜单中恢复默认设置' : '删除选中的文件（Delete）'
      if (selected) {
        const info = fileTypeInfo(selected)
        els.statusSelected.textContent = `${selected.name} · ${info.label} · ${formatBytes(utf8Bytes(selected.content))}`
      } else {
        els.statusSelected.textContent = '未选择文件'
      }
    }

    function renderRow(file) {
      const info = fileTypeInfo(file)
      const row = document.createElement('div')
      row.className = 'fm-row' + (file.system ? ' system-file' : '') + (file.id === state.selectedId ? ' selected' : '')
      row.dataset.id = file.id
      row.setAttribute('role', 'row')
      row.setAttribute('aria-selected', file.id === state.selectedId ? 'true' : 'false')

      const nameCell = document.createElement('div')
      nameCell.className = 'fm-cell fm-name-cell'
      nameCell.setAttribute('role', 'gridcell')
      const icon = document.createElement('span')
      icon.className = `fm-file-icon kind-${info.kind}`
      icon.setAttribute('aria-hidden', 'true')
      icon.innerHTML = ICONS[info.kind] || ICONS.file
      const name = document.createElement('span')
      name.className = 'fm-file-name'
      name.textContent = file.name
      name.title = file.name
      nameCell.append(icon, name)
      if (file.system) {
        const badge = document.createElement('span')
        badge.className = 'fm-badge'
        badge.textContent = '系统'
        badge.title = '系统设置文件：保存修改即更新系统设置'
        nameCell.appendChild(badge)
      }

      const typeCell = document.createElement('div')
      typeCell.className = 'fm-cell fm-type'
      typeCell.setAttribute('role', 'gridcell')
      typeCell.textContent = info.label

      const sizeCell = document.createElement('div')
      sizeCell.className = 'fm-cell fm-size'
      sizeCell.setAttribute('role', 'gridcell')
      sizeCell.textContent = formatBytes(utf8Bytes(file.content))
      sizeCell.title = `${file.content.length} 个字符`

      const timeCell = document.createElement('div')
      timeCell.className = 'fm-cell fm-time'
      timeCell.setAttribute('role', 'gridcell')
      timeCell.textContent = formatDateTime(file.updatedAt)
      timeCell.title = file.updatedAt > 0 ? new Date(file.updatedAt).toLocaleString() : '尚未记录修改时间'

      const moreCell = document.createElement('div')
      moreCell.className = 'fm-cell fm-more-cell'
      moreCell.setAttribute('role', 'gridcell')
      const moreBtn = document.createElement('button')
      moreBtn.type = 'button'
      moreBtn.className = 'fm-more-btn'
      moreBtn.textContent = '⋯'
      moreBtn.title = '文件操作（也可右键）'
      moreBtn.setAttribute('aria-label', `操作：${file.name}`)
      moreBtn.setAttribute('aria-haspopup', 'menu')
      moreBtn.addEventListener('click', event => {
        event.stopPropagation()
        selectFile(file.id, { focusList: false })
        const rect = moreBtn.getBoundingClientRect()
        openMenu(file, rect.right - 4, rect.bottom + 4)
      })
      moreBtn.addEventListener('contextmenu', event => {
        event.preventDefault()
        event.stopPropagation()
        selectFile(file.id, { focusList: false })
        openMenu(file, event.clientX, event.clientY)
      })
      moreCell.appendChild(moreBtn)

      row.append(nameCell, typeCell, sizeCell, timeCell, moreCell)
      row.addEventListener('click', event => {
        if (event.target.closest('.fm-more-btn')) {
          return
        }
        selectFile(file.id, { focusList: true })
      })
      row.addEventListener('dblclick', event => {
        if (event.target.closest('.fm-more-btn')) {
          return
        }
        hideMenu({ restoreFocus: false })
        openDefaultFile(file)
      })
      row.addEventListener('contextmenu', event => {
        event.preventDefault()
        selectFile(file.id, { focusList: false })
        openMenu(file, event.clientX, event.clientY)
      })
      return row
    }

    function renderList() {
      const visible = getVisibleFiles()
      const systemCount = state.files.filter(file => file.system).length
      els.countAll.textContent = String(state.files.length)
      els.countSystem.textContent = String(systemCount)
      els.countLibrary.textContent = String(state.files.length - systemCount)
      for (const button of els.navFilter.querySelectorAll('.fm-nav-item')) {
        const active = button.dataset.filter === state.filter
        button.classList.toggle('active', active)
        button.setAttribute('aria-selected', active ? 'true' : 'false')
      }

      els.fileList.textContent = ''
      for (const file of visible) {
        els.fileList.appendChild(renderRow(file))
      }
      const empty = visible.length === 0
      els.fileList.classList.toggle('hidden', empty)
      els.emptyState.classList.toggle('hidden', !empty)
      if (empty) {
        let title = '暂无文件'
        let desc = ''
        const query = state.query.trim()
        if (query) {
          title = '没有匹配的文件'
          desc = `没有找到名称包含「${query}」的文件，试试其他关键词。`
        } else if (state.filter === 'library') {
          title = '文件库为空'
          desc = '在记事本或代码运行器中保存文件后，文件会显示在这里与桌面上。'
        } else if (state.filter === 'system') {
          title = '没有系统文件'
          desc = '当前本地存储中没有可显示的系统文件。'
        } else if (!state.files.length) {
          desc = '当前没有可显示的文件。'
        }
        els.emptyTitle.textContent = title
        els.emptyDesc.textContent = desc
      }
      const systemNote = systemCount ? '（含 1 个系统文件）' : ''
      els.statusCount.textContent = visible.length === state.files.length
        ? `共 ${state.files.length} 个文件${systemNote}`
        : `显示 ${visible.length} / ${state.files.length} 个文件${systemNote}`
      updateSelectionUi()
    }

    function applyView() {
      const visible = getVisibleFiles()
      if (state.selectedId && !visible.some(file => file.id === state.selectedId)) {
        state.selectedId = null
      }
      renderList()
    }

    function refreshFiles() {
      state.files = store.list()
      applyView()
    }

    async function renameFile(file) {
      if (!file) {
        return
      }
      if (file.system) {
        ctx.notify('系统设置文件不支持重命名', 'error')
        return
      }
      const dot = file.name.lastIndexOf('.')
      const suffix = dot > 0 ? file.name.slice(dot) : ''
      const input = await Dialog.prompt('请输入新的文件名（可自定义后缀）', file.name, { title: '重命名' })
      if (input === null) {
        return
      }
      const result = store.rename(file.id, FileStore.cleanName(input, suffix))
      if (!result.ok) {
        ctx.notify(result.error, 'error')
        return
      }
      state.selectedId = result.file.id
      refreshAll()
      ctx.notify(`已重命名为 ${result.file.name}`, 'success')
    }

    async function deleteFile(file) {
      if (!file) {
        return
      }
      if (file.system) {
        ctx.notify('系统设置文件不支持删除，可在右键菜单中恢复默认设置', 'error')
        return
      }
      const confirmed = await Dialog.confirm(`确定删除文件「${file.name}」吗？删除后不可恢复。`, { title: '删除文件', okText: '删除', danger: true })
      if (!confirmed) {
        return
      }
      if (!store.remove(file.id)) {
        ctx.notify('删除失败，浏览器存储不可用', 'error')
        return
      }
      if (state.selectedId === file.id) {
        state.selectedId = null
      }
      refreshAll()
      ctx.notify(`已删除 ${file.name}`, 'success')
    }

    async function resetDefaultSettings() {
      const confirmed = await Dialog.confirm('将「设置.json」恢复为默认设置？桌面背景与任务栏设置会被重置，文件库中的其他文件不受影响。', { title: '恢复默认设置', okText: '恢复默认', danger: true })
      if (!confirmed) {
        return
      }
      const result = SettingsStore.reset()
      if (!result.ok) {
        ctx.notify(result.error, 'error')
        return
      }
      if (state.selectedId === SettingsStore.FILE_ID) {
        state.selectedId = SettingsStore.FILE_ID
      }
      refreshAll()
      ctx.notify('设置已恢复默认', 'success')
    }

    function downloadFileEntry(file) {
      if (!file) {
        return
      }
      const info = fileTypeInfo(file)
      downloadFile(file.name, file.content, info.mime)
      ctx.notify(`已下载 ${file.name}`, 'success')
    }

    // ===== 右键菜单 =====
    function buildMenuItems(file) {
      if (file.system) {
        return [
          { label: '用记事本编辑', action: () => openFileIn(file, 'notepad') },
          { label: '查看详情', action: () => showDetails(file) },
          { label: '下载', action: () => downloadFileEntry(file) },
          { separator: true },
          { label: '恢复默认设置', danger: true, action: () => resetDefaultSettings() },
          { separator: true },
          { label: '重命名', disabled: true, hint: '系统文件不可用' },
          { label: '删除', disabled: true, hint: '系统文件不可用' }
        ]
      }
      const useRunner = defaultAppFor(file) === 'js-runner'
      const items = [
        { label: '打开', action: () => openFileIn(file, useRunner ? 'js-runner' : 'notepad') }
      ]
      if (useRunner) {
        items.push({ label: '用记事本打开', action: () => openFileIn(file, 'notepad') })
      } else {
        items.push({ label: '用代码运行器打开', action: () => openFileIn(file, 'js-runner') })
      }
      items.push(
        { separator: true },
        { label: '查看详情', action: () => showDetails(file) },
        { label: '下载', action: () => downloadFileEntry(file) },
        { separator: true },
        { label: '重命名', action: () => renameFile(file) },
        { label: '删除', danger: true, action: () => deleteFile(file) }
      )
      return items
    }

    function openMenu(file, x, y) {
      hideMenu({ restoreFocus: false })
      if (!file) {
        return
      }
      const menu = els.contextMenu
      menu.textContent = ''
      for (const item of buildMenuItems(file)) {
        if (item.separator) {
          const separator = document.createElement('div')
          separator.className = 'fm-menu-sep'
          separator.setAttribute('role', 'separator')
          menu.appendChild(separator)
          continue
        }
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'fm-menu-item' + (item.danger ? ' danger' : '')
        button.setAttribute('role', 'menuitem')
        button.disabled = Boolean(item.disabled)
        const label = document.createElement('span')
        label.textContent = item.label
        button.appendChild(label)
        if (item.hint) {
          const hint = document.createElement('span')
          hint.className = 'fm-menu-hint'
          hint.textContent = item.hint
          button.appendChild(hint)
        }
        if (!item.disabled) {
          button.addEventListener('click', () => {
            hideMenu()
            if (item.action) {
              item.action()
            }
          })
        }
        menu.appendChild(button)
      }
      menu.hidden = false
      menu.style.left = '0px'
      menu.style.top = '0px'
      const rect = menu.getBoundingClientRect()
      const maxLeft = Math.max(6, window.innerWidth - rect.width - 6)
      const maxTop = Math.max(6, window.innerHeight - rect.height - 6)
      menu.style.left = `${Math.max(6, Math.min(x, maxLeft))}px`
      menu.style.top = `${Math.max(6, Math.min(y, maxTop))}px`
      menuOpen = true
      const first = menu.querySelector('.fm-menu-item:not(:disabled)')
      if (first) {
        first.focus({ preventScroll: true })
      }
    }

    function hideMenu(options) {
      if (!menuOpen && els.contextMenu.hidden) {
        return
      }
      const hadFocus = els.contextMenu.contains(document.activeElement)
      menuOpen = false
      els.contextMenu.hidden = true
      els.contextMenu.textContent = ''
      const restoreFocus = !options || options.restoreFocus !== false
      if (restoreFocus && hadFocus && !detailsOpen && !Dialog.isOpen()) {
        els.fileList.focus({ preventScroll: true })
      }
    }

    els.contextMenu.addEventListener('keydown', event => {
      if (!menuOpen) {
        return
      }
      const buttons = Array.from(els.contextMenu.querySelectorAll('.fm-menu-item:not(:disabled)'))
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        hideMenu()
        return
      }
      if (event.key === 'Tab') {
        event.preventDefault()
        hideMenu()
        return
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        if (!buttons.length) {
          return
        }
        const index = buttons.indexOf(document.activeElement)
        const delta = event.key === 'ArrowDown' ? 1 : -1
        const next = index === -1
          ? (delta > 0 ? 0 : buttons.length - 1)
          : (index + delta + buttons.length) % buttons.length
        buttons[next].focus()
        return
      }
      if (event.key === 'Home' && buttons.length) {
        event.preventDefault()
        buttons[0].focus()
        return
      }
      if (event.key === 'End' && buttons.length) {
        event.preventDefault()
        buttons[buttons.length - 1].focus()
      }
    })

    document.addEventListener('pointerdown', event => {
      if (menuOpen && !els.contextMenu.contains(event.target)) {
        hideMenu({ restoreFocus: false })
      }
    }, true)
    window.addEventListener('blur', () => hideMenu({ restoreFocus: false }))
    window.addEventListener('resize', () => hideMenu({ restoreFocus: false }))
    els.fileList.addEventListener('scroll', () => hideMenu({ restoreFocus: false }))

    // ===== 文件详情弹窗 =====
    function closeDetails() {
      if (!detailsOpen) {
        return
      }
      detailsOpen = false
      if (detailsKeyHandler) {
        document.removeEventListener('keydown', detailsKeyHandler, true)
        detailsKeyHandler = null
      }
      if (detailsMask) {
        detailsMask.remove()
        detailsMask = null
      }
      const target = detailsReturnFocus && detailsReturnFocus.isConnected ? detailsReturnFocus : els.fileList
      detailsReturnFocus = null
      if (target && typeof target.focus === 'function') {
        target.focus({ preventScroll: true })
      }
    }

    function showDetails(file) {
      if (!file) {
        return
      }
      hideMenu({ restoreFocus: false })
      closeDetails()

      const info = fileTypeInfo(file)
      const content = typeof file.content === 'string' ? file.content : ''
      const mask = document.createElement('div')
      mask.className = 'fm-modal-mask'
      mask.innerHTML = `
        <div class="fm-modal" role="dialog" aria-modal="true" aria-label="文件详情" tabindex="-1">
          <div class="fm-modal-header">
            <span class="fm-modal-title">文件详情</span>
            <button class="fm-modal-close" type="button" aria-label="关闭">×</button>
          </div>
          <div class="fm-modal-body">
            <div class="fm-detail-head">
              <span class="fm-detail-icon" data-role="icon" aria-hidden="true"></span>
              <div class="fm-detail-heading">
                <div class="fm-detail-name" data-role="name"></div>
                <div class="fm-detail-kind" data-role="kind"></div>
              </div>
            </div>
            <dl class="fm-detail-grid" data-role="meta"></dl>
            <div class="fm-detail-note" data-role="note"></div>
            <div class="fm-preview-title">内容预览<span data-role="previewHint"></span></div>
            <pre class="fm-preview" data-role="preview" tabindex="0"></pre>
          </div>
          <div class="fm-modal-footer">
            <button class="toolbar-btn" type="button" data-action="download">下载</button>
            <button class="toolbar-btn primary-btn" type="button" data-action="edit"></button>
            <button class="toolbar-btn" type="button" data-action="close">关闭</button>
          </div>
        </div>`

      const modal = mask.querySelector('.fm-modal')
      const iconEl = mask.querySelector('[data-role="icon"]')
      iconEl.classList.add(`kind-${info.kind}`)
      iconEl.innerHTML = ICONS[info.kind] || ICONS.file
      const nameEl = mask.querySelector('[data-role="name"]')
      nameEl.textContent = file.name
      nameEl.title = file.name
      mask.querySelector('[data-role="kind"]').textContent = `${info.label}${file.system ? ' · 系统文件' : ''}`

      const metaEl = mask.querySelector('[data-role="meta"]')
      const addMeta = (label, value, mono) => {
        const dt = document.createElement('dt')
        dt.textContent = label
        const dd = document.createElement('dd')
        dd.textContent = value
        if (mono) {
          dd.className = 'mono'
        }
        metaEl.append(dt, dd)
      }
      addMeta('类型', info.label)
      addMeta('大小', `${formatBytes(utf8Bytes(content))}（${content.length} 个字符）`)
      addMeta('创建时间', formatDateTime(file.createdAt))
      addMeta('修改时间', formatDateTime(file.updatedAt))
      addMeta('存储位置', file.system ? 'localStorage · webos:settings' : 'localStorage · webos:files', true)

      mask.querySelector('[data-role="note"]').textContent = file.system
        ? '系统设置文件：内容直接映射 localStorage 的 webos:settings 键。用记事本打开并保存即等于修改设置，桌面会立即应用新设置；重命名与删除不可用。'
        : '保存在 localStorage 的 webos:files 文件库中，可在记事本或代码运行器中打开编辑，保存后桌面图标与文件管理器会同步更新。'

      const truncated = content.length > PREVIEW_LIMIT
      const previewEl = mask.querySelector('[data-role="preview"]')
      previewEl.textContent = content ? (truncated ? `${content.slice(0, PREVIEW_LIMIT)}…` : content) : '（空文件）'
      mask.querySelector('[data-role="previewHint"]').textContent = truncated
        ? `仅显示前 ${PREVIEW_LIMIT} 个字符，共 ${content.length} 个字符`
        : (content ? `共 ${content.length} 个字符` : '')

      const editBtn = mask.querySelector('[data-action="edit"]')
      editBtn.textContent = file.system ? '用记事本编辑' : '用记事本打开'
      mask.querySelector('.fm-modal-close').addEventListener('click', closeDetails)
      mask.querySelector('[data-action="close"]').addEventListener('click', closeDetails)
      mask.querySelector('[data-action="download"]').addEventListener('click', () => downloadFileEntry(file))
      editBtn.addEventListener('click', () => {
        closeDetails()
        openFileIn(file, 'notepad')
      })
      mask.addEventListener('mousedown', event => {
        if (event.target === mask) {
          closeDetails()
        }
      })

      detailsMask = mask
      detailsOpen = true
      detailsReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      detailsKeyHandler = event => {
        if (!detailsOpen || !detailsMask) {
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closeDetails()
          return
        }
        if (event.key === 'Tab') {
          const focusables = Array.from(detailsMask.querySelectorAll('button:not(:disabled), [tabindex="0"]'))
          if (!focusables.length) {
            event.preventDefault()
            return
          }
          const index = focusables.indexOf(document.activeElement)
          let next
          if (index === -1) {
            next = event.shiftKey ? focusables.length - 1 : 0
          } else {
            next = (index + (event.shiftKey ? -1 : 1) + focusables.length) % focusables.length
          }
          event.preventDefault()
          focusables[next].focus()
        }
      }
      document.addEventListener('keydown', detailsKeyHandler, true)
      document.body.appendChild(mask)
      modal.focus({ preventScroll: true })
    }

    // ===== 文件存储位置与剩余空间统计 =====
    function formatPercent(ratio) {
      const percent = ratio * 100
      if (percent > 0 && percent < 0.01) {
        return '<0.01%'
      }
      return `${percent.toFixed(2)}%`
    }

    function renderLocations(summary) {
      els.breakdown.textContent = ''
      if (!state.localAvailable) {
        const empty = document.createElement('div')
        empty.className = 'fm-breakdown-empty'
        empty.textContent = 'localStorage 不可用或已被浏览器禁用，无法读取文件存储位置大小。'
        els.breakdown.appendChild(empty)
        return
      }
      const libraryCount = state.files.filter(file => !file.system).length
      for (const location of summary.locations) {
        const item = document.createElement('div')
        item.className = `fm-store-location cat-${location.id}`
        item.title = `${location.label}：localStorage 键 ${location.key}，实际占用 ${formatBytes(location.bytes)}`
        const head = document.createElement('div')
        head.className = 'fm-store-head'
        const dot = document.createElement('span')
        dot.className = 'fm-breakdown-dot'
        const label = document.createElement('span')
        label.className = 'fm-store-label'
        label.textContent = location.label
        const bytes = document.createElement('span')
        bytes.className = 'fm-store-bytes'
        bytes.textContent = formatBytes(location.bytes)
        head.append(dot, label, bytes)
        const key = document.createElement('div')
        key.className = 'fm-store-key'
        key.textContent = location.key
        const desc = document.createElement('div')
        desc.className = 'fm-store-desc'
        if (location.id === 'files') {
          desc.textContent = location.present ? `${libraryCount} 个文件 · 记事本 / 代码运行器` : '暂无文件 · 记事本 / 代码运行器'
        } else {
          desc.textContent = location.present ? '设置文件 · 设置 App /「设置.json」' : '暂无设置文件'
        }
        item.append(head, key, desc)
        els.breakdown.appendChild(item)
      }
    }

    function renderStorage() {
      const summary = state.summary
      const usedText = state.localAvailable ? formatBytes(summary.totalBytes) : '—'
      els.usedValue.textContent = usedText
      if (state.localAvailable) {
        els.usedSub.textContent = `文件库 + 系统设置 · 共 ${state.files.length} 个文件`
      } else {
        els.usedSub.textContent = 'localStorage 不可用或已被禁用'
      }

      const estimate = state.estimate
      if (estimate.supported) {
        els.remainingValue.textContent = formatBytes(estimate.remaining)
        els.remainingSub.textContent = state.estimateLoading ? '正在刷新浏览器估算…' : `可用配额 ${formatBytes(estimate.quota)}`
        els.estimateBadge.textContent = state.estimateLoading ? '查询中…' : '浏览器估算'
        els.estimateBadge.classList.remove('unavailable')
        els.estimateDetail.textContent = `本站估算已用 ${formatBytes(estimate.usage)}（含离线缓存等） · 总配额 ${formatBytes(estimate.quota)} · 估算使用率 ${formatPercent(estimate.ratio)}`
        els.storageMeter.classList.toggle('full', estimate.ratio >= 0.9)
        els.storageMeterFill.style.width = `${Math.min(100, estimate.ratio * 100).toFixed(2)}%`
        els.storageMeter.setAttribute('aria-valuenow', String(Math.round(estimate.ratio * 100)))
      } else if (state.estimateLoading) {
        els.remainingValue.textContent = '—'
        els.remainingSub.textContent = '正在查询浏览器配额…'
        els.estimateBadge.textContent = '查询中…'
        els.estimateBadge.classList.remove('unavailable')
        els.estimateDetail.textContent = '正在通过 navigator.storage.estimate() 查询本地数据存储配额…'
        els.storageMeter.classList.remove('full')
        els.storageMeterFill.style.width = '0%'
        els.storageMeter.setAttribute('aria-valuenow', '0')
      } else {
        els.remainingValue.textContent = '—'
        els.remainingSub.textContent = state.estimateError || '当前浏览器不支持剩余空间估算'
        els.estimateBadge.textContent = '不可用'
        els.estimateBadge.classList.add('unavailable')
        els.estimateDetail.textContent = '无法获取浏览器估算配额，仅显示文件存储位置占用。'
        els.storageMeter.classList.remove('full')
        els.storageMeterFill.style.width = '0%'
        els.storageMeter.setAttribute('aria-valuenow', '0')
      }

      els.statusStorage.textContent = `文件存储已用 ${usedText}`
      renderLocations(summary)
    }

    function readLocalEntries() {
      const entries = []
      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const key = localStorage.key(i)
          if (key === null) {
            continue
          }
          entries.push({ key, value: localStorage.getItem(key) })
        }
        state.localAvailable = true
      } catch (e) {
        state.localAvailable = false
      }
      return entries
    }

    async function refreshStorage() {
      const token = (storageToken += 1)
      const entries = readLocalEntries()
      state.summary = summarizeLocations(entries)
      state.estimateLoading = true
      state.estimateError = ''
      els.refreshStorageBtn.classList.add('spinning')
      renderStorage()

      let next = { supported: false, usage: 0, quota: 0, remaining: 0, ratio: 0 }
      let error = ''
      if (!navigator.storage || typeof navigator.storage.estimate !== 'function') {
        error = '当前浏览器不支持存储空间估算'
      } else {
        try {
          const raw = await navigator.storage.estimate()
          if (token !== storageToken) {
            return
          }
          next = storageFromEstimate(raw)
          error = next.supported ? '' : '浏览器未返回有效的配额信息'
        } catch (e) {
          if (token !== storageToken) {
            return
          }
          error = '查询存储配额失败，请稍后重试'
        }
      }
      if (token !== storageToken) {
        return
      }
      state.estimate = next
      state.estimateError = error
      state.estimateLoading = false
      els.refreshStorageBtn.classList.remove('spinning')
      renderStorage()
    }

    function refreshAll() {
      refreshFiles()
      refreshStorage()
    }

    // ===== 交互绑定 =====
    els.openBtn.addEventListener('click', () => openDefaultFile(getSelectedFile()))
    els.detailsBtn.addEventListener('click', () => showDetails(getSelectedFile()))
    els.downloadBtn.addEventListener('click', () => downloadFileEntry(getSelectedFile()))
    els.renameBtn.addEventListener('click', () => renameFile(getSelectedFile()))
    els.deleteBtn.addEventListener('click', () => deleteFile(getSelectedFile()))
    els.refreshBtn.addEventListener('click', refreshAll)
    els.refreshStorageBtn.addEventListener('click', refreshStorage)

    els.navFilter.addEventListener('click', event => {
      const button = event.target.closest('.fm-nav-item[data-filter]')
      if (!button) {
        return
      }
      state.filter = button.dataset.filter
      applyView()
    })

    els.searchInput.addEventListener('input', () => {
      state.query = els.searchInput.value
      applyView()
    })

    document.addEventListener('keydown', event => {
      if (detailsOpen || menuOpen || Dialog.isOpen()) {
        return
      }
      const target = event.target instanceof Element ? event.target : null
      const typing = target && target.closest('input, textarea, select')
      if (typing) {
        if (event.key === 'Escape' && target === els.searchInput && els.searchInput.value) {
          event.preventDefault()
          event.stopPropagation()
          els.searchInput.value = ''
          state.query = ''
          applyView()
        }
        return
      }
      const active = document.activeElement
      const onList = active === els.fileList || active === document.body
      if (onList && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const visible = getVisibleFiles()
        if (!visible.length) {
          return
        }
        let index = visible.findIndex(file => file.id === state.selectedId)
        if (event.key === 'Home') {
          index = 0
        } else if (event.key === 'End') {
          index = visible.length - 1
        } else if (event.key === 'ArrowDown') {
          index = index === -1 ? 0 : Math.min(visible.length - 1, index + 1)
        } else {
          index = index === -1 ? visible.length - 1 : Math.max(0, index - 1)
        }
        selectFile(visible[index].id, { focusList: true })
        const row = Array.from(els.fileList.children).find(item => item.dataset.id === visible[index].id)
        if (row) {
          row.scrollIntoView({ block: 'nearest' })
        }
        return
      }
      if (event.key === 'Enter' && onList) {
        const file = getSelectedFile()
        if (file) {
          event.preventDefault()
          openDefaultFile(file)
        }
        return
      }
      if (event.key === 'F2') {
        const file = getSelectedFile()
        if (file) {
          event.preventDefault()
          renameFile(file)
        }
        return
      }
      if (event.key === 'Delete') {
        const file = getSelectedFile()
        if (file) {
          event.preventDefault()
          deleteFile(file)
        }
        return
      }
      if (event.key === 'F5') {
        event.preventDefault()
        refreshAll()
        return
      }
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        const file = getSelectedFile()
        if (file) {
          event.preventDefault()
          const row = Array.from(els.fileList.children).find(item => item.dataset.id === file.id)
          const rect = (row || els.fileList).getBoundingClientRect()
          openMenu(file, rect.left + 56, rect.top + 20)
        }
      }
    })

    window.addEventListener('storage', event => {
      const relevant = event.key === null ||
        event.key === 'webos:files' ||
        event.key === 'webos:settings' ||
        event.key === 'webos:settings:meta'
      if (relevant) {
        state.files = store.list()
        applyView()
      }
      refreshStorage()
    })
    window.addEventListener('focus', () => refreshStorage())
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        refreshFiles()
        refreshStorage()
      }
    })

    refreshAll()
  })
})
