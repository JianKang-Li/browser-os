const APPS = [
  {
    id: 'file-manager',
    name: '文件管理器',
    url: 'apps/file-manager/index.html',
    width: 1000,
    height: 660,
    icon: '<svg viewBox="0 0 24 24"><path d="M10,4H4C2.89,4 2,4.89 2,6V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V8C22,6.89 21.1,6 20,6H12L10,4Z"/></svg>'
  },
  {
    id: 'notepad',
    name: '记事本',
    url: 'apps/notepad/index.html',
    width: 720,
    height: 520,
    icon: '<svg viewBox="0 0 24 24"><path d="M13,9H18.5L13,3.5V9M6,2H14L20,8V20A2,2 0 0,1 18,22H6C4.89,22 4,21.1 4,20V4C4,2.89 4.89,2 6,2M15,18V16H6V18H15M18,14V12H6V14H18Z"/></svg>'
  },
  {
    id: 'text-diff',
    name: '文本比较',
    url: 'apps/text-diff/index.html',
    width: 1060,
    height: 700,
    icon: '<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="M3,4A2,2 0 0,1 5,2H10A2,2 0 0,1 12,4V20A2,2 0 0,1 10,22H5A2,2 0 0,1 3,20V4ZM5.5,11V13H9.5V11H5.5ZM13,4A2,2 0 0,1 15,2H19A2,2 0 0,1 21,4V20A2,2 0 0,1 19,22H15A2,2 0 0,1 13,20V4ZM15.5,11V13H17V14.5H18.5V13H20V11H18.5V9.5H17V11H15.5Z"/></svg>'
  },
  {
    id: 'js-runner',
    name: '代码运行器',
    url: 'apps/js-runner/index.html',
    width: 900,
    height: 640,
    icon: '<svg viewBox="0 0 24 24"><path d="M8,3A2,2 0 0,0 6,5V9A2,2 0 0,1 4,11H3V13H4A2,2 0 0,1 6,15V19A2,2 0 0,0 8,21H10V19H8V14A2,2 0 0,0 6,12A2,2 0 0,0 8,10V5H10V3M16,3A2,2 0 0,0 14,5V9A2,2 0 0,1 12,11H11V13H12A2,2 0 0,1 14,15V19A2,2 0 0,0 16,21H18V19H16V14A2,2 0 0,0 14,12A2,2 0 0,0 16,10V5H18V3"/></svg>'
  },
  {
    id: 'base64',
    name: '编码转换',
    url: 'apps/base64/index.html',
    width: 760,
    height: 560,
    icon: '<svg viewBox="0 0 24 24"><path d="M11,4H4V11H6V6.41L12.59,13L14,11.59L7.41,5H11V4M13,20H20V13H18V17.59L11.41,11L10,12.41L16.59,19H13V20Z"/></svg>'
  },
  {
    id: 'token-quota',
    name: 'Token 额度计算',
    url: 'apps/token-quota/index.html',
    width: 620,
    height: 560,
    icon: '<svg viewBox="0 0 24 24"><path d="M7,2H17A2,2 0 0,1 19,4V20A2,2 0 0,1 17,22H7A2,2 0 0,1 5,20V4A2,2 0 0,1 7,2M7,4V8H17V4H7M7,10V12H9V10H7M11,10V12H13V10H11M15,10V12H17V10H15M7,14V16H9V14H7M11,14V16H13V14H11M15,14V16H17V14H15M7,18V20H9V18H7M11,18V20H13V18H11M15,18V20H17V18H15Z"/></svg>'
  },
  {
    id: 'timestamp',
    name: '时间戳转换',
    url: 'apps/timestamp/index.html',
    width: 760,
    height: 620,
    icon: '<svg viewBox="0 0 24 24"><path d="M11.99,2C6.47,2 2,6.48 2,12s4.47,10 9.99,10C17.52,22 22,17.52 22,12S17.52,2 11.99,2zM12,20c-4.42,0 -8,-3.58 -8,-8s3.58,-8 8,-8 8,3.58 8,8 -3.58,8 -8,8zM12.5,7H11v6l5.25,3.15 0.75,-1.23 -4.5,-2.67z"/></svg>'
  },
  {
    id: 'text-tools',
    name: '文本处理工具集',
    url: 'apps/text-tools/index.html',
    width: 900,
    height: 640,
    icon: '<svg viewBox="0 0 24 24"><path d="M19,3H5C3.89,3 3,3.89 3,5V19C3,20.1 3.89,21 5,21H19C20.1,21 21,20.1 21,19V5C21,3.89 20.11,3 19,3M17,9H7V7H17V9M17,13H7V11H17V13M14,17H7V15H14V17Z"/></svg>'
  },
  {
    id: 'settings',
    name: '设置',
    url: 'apps/settings/index.html',
    width: 720,
    height: 600,
    singleton: true,
    icon: '<svg viewBox="0 0 24 24"><path d="M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z"/></svg>'
  }
]

const APP_MAP = {}
for (const app of APPS) {
  APP_MAP[app.id] = app
}

const DEFAULT_PINNED = APPS.map(app => app.id)
