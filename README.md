# browser-os

浏览器操作系统（WebOS）形态的纯静态网页工具平台：一个桌面外壳 + 若干独立 App 窗口，支持多开与全屏。

## 当前状态

一期已完成桌面外壳与 9 个 App，验收中；已支持 PWA 离线缓存与安装到桌面，二期规划见需求文档第 9 节。

- 需求文档：[docs/需求文档.md](docs/需求文档.md)
- 代码来源：本地 `codeRun`（代码运行器、编码转换、Token 额度计算）

## 一期 App

| App | 说明 |
| --- | --- |
| 文件管理器 | 新增，按文件所在存储位置展示占用（记事本/代码运行器的 `webos:files` 文件库、设置文件的 `webos:settings`）与浏览器估算剩余空间；列出文件库与系统「设置.json」，支持右键（或行尾 ⋯ 按钮）打开、查看详情与内容预览、下载、重命名、删除、恢复默认设置，支持搜索与键盘操作 |
| 记事本 | 新增，纯文本编辑、文件库（保存/打开/另存为/重命名/删除/导出）、自动草稿、查找替换 |
| 文本比较 | 新增，左右双栏文本对照、行级差异对齐、行内词/字级高亮，支持新增/删除/修改统计、差异跳转、忽略空白/大小写、仅显示差异、载入本地文本文件 |
| 文件库 | 记事本与代码运行器共用一份 localStorage 文件库，桌面以图标展示，可右键指定 App 打开/下载/重命名/删除 |
| 代码运行器 | 迁自 codeRun，JS 编辑运行与 console 输出、文件库 |
| 编码转换 | 迁自 codeRun tools.html 的 Base64 面板，新增 URL（encodeURI / encodeURIComponent）编码与解码 |
| Token 额度计算 | 迁自 codeRun tools.html；输入单位可选 M/B/T，结果自动换算合适单位（最小 M） |
| 时间戳转换 | 新增，Unix 时间戳（秒/毫秒自动识别）与日期时间互转、当前时间戳复制、本地/UTC/ISO/相对时间展示 |
| 文本处理工具集 | 新增，大小写转换、行排序/去重/去空行/去空白、缩进与换行符处理、JSON/HTML 转义与反转义、文本统计 |
| 设置 | 单例，桌面背景（远程图片 URL）、任务栏选项、数据导出/导入/清除 |

## 共享模块

| 模块 | 说明 |
| --- | --- |
| `shared/dialog.js` | alert / confirm / prompt 弹窗组件，替代原生弹窗，返回 Promise；外壳与 App 共用 |
| `shared/settings-store.js` | 设置默认值/归一化与读写；把 `webos:settings` 映射为可编辑的系统文件「设置.json」，更新文件即修改设置 |
| `shared/file-manager.js` | 文件库读写与「打开文件」弹窗 |
| `shared/app-utils.js` | App 与外壳的 postMessage 桥接、实例级存储封装 |
| `shared/find-replace.js` | 查找替换面板 |

文本比较 App 的差异引擎位于 `apps/text-diff/diff-engine.js`：先以 Myers 算法完成行级最短编辑脚本比较，再对修改行做行内词元比较；编辑距离超过上限时退化为整段替换，避免大文本卡顿。可使用 Node.js 直接运行引擎单元测试：

```bash
node --test apps/text-diff/diff-engine.test.js
node --test apps/text-tools/operations.test.js
node --test apps/file-manager/storage-utils.test.js
```

## PWA 与离线

| 文件 | 说明 |
| --- | --- |
| `manifest.webmanifest` | 安装信息：名称、图标、`start_url`、`display: standalone` |
| `sw.js` | Service Worker：安装时预缓存全部页面资源，拦截导航与静态资源请求 |
| `icons/` | 192 / 512 / maskable / apple-touch 图标 |
| `js/pwa.js` | 外壳侧安装提示、更新检测与状态广播（`app:pwa` / `host:pwa-status`） |

- 首次访问后自动完成预缓存，断网可继续打开桌面与全部 App；`sw.js` 安装时会从 `js/registry.js` 自动解析各 App 页面及其引用的本地 CSS/JS 并加入预缓存。
- 运行缓存优先策略：页面与静态资源直接命中缓存并立即打开，同时在后台拉取最新版本更新缓存；首次加载或新增文件仍需联网。
- 安装：Chrome / Edge 判定可安装时，任务栏时钟左侧出现安装按钮；也可在「设置 → 离线与安装」中安装。安装后以独立窗口运行。
- 更新：检测到新版本时安装按钮变为「更新」（带提示点），点击确认后刷新，旧缓存自动清理。
- 远程桌面背景不进入缓存，断网期间回退纯色背景；数据仍只保存在 `localStorage`。
- Service Worker 需要安全上下文：`localhost` 或 https 有效，`file://` 直开时安装与离线不可用。

## 技术约束

- 原生 HTML/CSS/JavaScript，零构建、零第三方依赖
- 静态托管即可运行；推荐用本地静态服务器访问（`file://` 下剪贴板、Service Worker 等能力受限）

```bash
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080/
```

修改 App 页面、`shared/`、`js/` 或 `css/` 后无需更新版本号：资源采用缓存优先、后台更新，部署后通常再打开一次即可拿到最新文件；需要立即验证更新时可清除站点缓存或无痕窗口访问。新增 App 只需在 `apps/<id>/` 下创建页面并在 `js/registry.js` 的 `APPS` 中登记，无需修改 `index.html` 或 `sw.js`；仅当需要强制清空旧离线缓存时才递增 `sw.js` 的 `CACHE_VERSION`。

记事本与代码运行器的文件库是全局共享键 `webos:files`，单个文件上限 1MB；桌面图标从该键读取，导出按钮才写入本地下载目录。

系统设置 `webos:settings` 同时映射为文件管理器中可见的「设置.json」（虚拟文件，不占用 `webos:files`，文件名由系统保留；桌面图标区不展示该文件，只展示文件库中的普通文件）：

- 在文件管理器中用记事本打开该文件并保存，内容会写回 `webos:settings` 并立即应用；非法 JSON 或非对象内容会被拒绝，不会破坏当前设置。
- 在设置 App 中修改外观或任务栏后，设置文件内容同步更新（修改时间记录在 `webos:settings:meta`）；设置 App 或记事本正在显示该文件时，会自动同步另一方的修改。
- 文件管理器可右键「恢复默认设置」；系统设置文件不支持重命名与删除。剩余空间来自 `navigator.storage.estimate()`（浏览器估算，包含离线缓存等本站数据）；文件存储大小只统计文件所在的两个 localStorage 键 `webos:files`（记事本与代码运行器文件库）与 `webos:settings`，按键名与值的 UTF-16 字节计算，草稿、备份、任务栏设置等其它键不计入。
