# 独立开发指南

## 本地工作流

使用 Node.js 22.13 或更高版本。在仓库根目录运行 `npm ci`，再运行 `npm run dev`。打开 `http://127.0.0.1:5173`。开发模式只监听本机，用 `.tmp/dev-db` 隔离测试数据。前端支持热更新，修改服务端或预设后需重启开发进程。

| 目录 | 职责 |
| --- | --- |
| [client/src](../client/src/) | 画布库、登录、文档编辑、JSON 交换和播放端 |
| [client/src/canvas](../client/src/canvas/) | 场景类型、校验器、渲染器、组件和可视化编辑器 |
| [server](../server/) | Node 内置 HTTP 服务和 SQLite 存储 |
| [desktop](../desktop/) | Electron 主进程、渲染进程隔离、本机指标和文件夹入口 |
| [presets](../presets/) | 场景 JSON 和带校验值的索引 |
| [tests/browser](../tests/browser/) | 从浏览器请求到实际数据库的完整流程 |

服务端和客户端共享同一个场景校验器。新增元素类型时，依次更新场景类型、校验、插入目录、属性面板、渲染器和相应测试。内容来自 JSON 时必须通过校验，不应把任意 URL、脚本或本地路径桥接到宿主。自定义变量和表单响应由调用 `SceneRenderer` 的应用提供，默认播放端只提供内置交互。

## 单机版

运行 `npm run build:standalone` 生成可直接分发的 `dist/standalone/index.html` 和原生端使用的 `dist/validator.mjs`。HTML 内联了预设、缩略图、脚本、样式和许可声明，通过 CSP 限制主界面联网。单文件网页版的游戏子框架仅在用户绑定来源并启动后加载。直接打开文件即可试用。运行 `npm run standalone` 启动原生单机版。它以应用内协议加载同一份 HTML，无需 HTTP 端口。

单机版使用 [IndexedDB 存储适配器](../client/src/offline.ts)，与服务器版沿用相同的修订冲突规则和播放快照语义。禁止本地存储时应用会报错，不会把临时数据当成已保存的作品。

## 构建与测试

~~~sh
npm run build
npm test
npm run test:desktop
npm run test:e2e
npm run test:desktop:smoke
npm run test:standalone
npm run test:games
~~~

浏览器测试优先使用 Playwright 的 Chromium，也可使用系统 Chrome 或指定 `CHROME_PATH`。若未安装浏览器，可先运行 `npx playwright install chromium`。Electron 冒烟测试需要图形会话，它创建临时画布库并在测试结束后清理。测试不需要线上服务。

`npm run build:server` 生成单个 `dist/server.mjs`。它从同一项目的 `presets/` 加载场景，运行时不读取前端源码。使用 `npm run build:client` 生成 `dist/client/`。浏览器通过同源的 `/api/` 访问服务，无需在前端写入服务器地址或令牌。

## 发布文件

先完整构建，再按需打包。

~~~sh
npm run package -- win32 x64 --standalone
npm run package -- darwin arm64 --standalone
npm run package -- linux x64 --standalone
npm run package -- server
npm run package -- win32 x64
npm run package -- darwin arm64
npm run package -- linux x64
~~~

产物位于 `out/` 或 `CANVAS_OUT` 指定的空目录。单机桌面包不含服务端程序，服务器版客户端附带本机服务，打包时下载目标平台的 Electron。请在 macOS 上构建 macOS 包，默认只做本地临时签名。分发时保留运行时的许可证和第三方声明。

发布前核实预设索引、干净工作区的完整构建、测试结果、发行文件校验值和版本号。不要提交应用数据目录、现场截图、用户作品、令牌或私钥。仓库中两张界面截图均使用示例数据。
