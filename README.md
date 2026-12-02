# browser-os

浏览器操作系统（WebOS）形态的纯静态网页工具平台：一个桌面外壳 + 若干独立 App 窗口，支持多开与全屏。

## 当前状态

一期已完成桌面外壳与 5 个 App，验收中；二期规划见需求文档第 9 节。

- 需求文档：[docs/需求文档.md](docs/需求文档.md)
- 代码来源：本地 `codeRun`（代码运行器、Base64 加解密、Token 额度计算）

## 一期 App

| App | 说明 |
| --- | --- |
| 记事本 | 新增，纯文本编辑、文件库（保存/打开/另存为/重命名/删除/导出）、自动草稿、查找替换 |
| 文件库 | 记事本与代码运行器共用一份 localStorage 文件库，桌面以图标展示，可右键指定 App 打开/下载/重命名/删除 |
| 代码运行器 | 迁自 codeRun，JS 编辑运行与 console 输出、文件库 |
| Base64 加解密 | 迁自 codeRun tools.html |
| Token 额度计算 | 迁自 codeRun tools.html |
| 设置 | 单例，桌面背景（远程图片 URL）、任务栏选项、数据导出/导入/清除 |

## 共享模块

| 模块 | 说明 |
| --- | --- |
| `shared/dialog.js` | alert / confirm / prompt 弹窗组件，替代原生弹窗，返回 Promise；外壳与 App 共用 |
| `shared/file-manager.js` | 文件库读写与「打开文件」弹窗 |
| `shared/app-utils.js` | App 与外壳的 postMessage 桥接、实例级存储封装 |
| `shared/find-replace.js` | 查找替换面板 |

## 技术约束

- 原生 HTML/CSS/JavaScript，零构建、零第三方依赖
- 静态托管即可运行；推荐用本地静态服务器访问（`file://` 下剪贴板、Service Worker 等能力受限）

```bash
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080/
```

修改 App 页面、`shared/`、`js/` 或 `css/` 后，需同步更新 `js/registry.js` 的 `APP_VERSION` 与各页面本地资源引用处的 `?v=`（两者保持一致），否则浏览器可能命中旧缓存。

记事本与代码运行器的文件库是全局共享键 `webos:files`，单个文件上限 1MB；桌面图标从该键读取，导出按钮才写入本地下载目录。
