# browser-os

浏览器操作系统（WebOS）形态的纯静态网页工具平台：一个桌面外壳 + 若干独立 App 窗口，支持多开与全屏。

## 当前状态

一期需求评审中，尚未开始编码。

- 需求文档：[docs/需求文档.md](docs/需求文档.md)
- 代码来源：本地 `codeRun`（代码运行器、Base64 加解密、Token 额度计算）

## 一期 App

| App | 说明 |
| --- | --- |
| 记事本 | 新增，纯文本编辑、打开/下载 txt、自动草稿、查找替换 |
| 代码运行器 | 迁自 codeRun，JS 编辑运行与 console 输出 |
| Base64 加解密 | 迁自 codeRun tools.html |
| Token 额度计算 | 迁自 codeRun tools.html |
| 设置 | 单例，桌面背景（远程图片 URL）、任务栏选项、数据导出/导入/清除 |

## 技术约束

- 原生 HTML/CSS/JavaScript，零构建、零第三方依赖
- 静态托管即可运行；推荐用本地静态服务器访问（`file://` 下剪贴板、Service Worker 等能力受限）

```bash
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080/
```

修改 App 页面或共享脚本后，如需强制刷新缓存，可同步更新 `js/registry.js` 中的 `APP_VERSION`。
