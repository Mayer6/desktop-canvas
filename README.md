# 桌面画布 · Desktop Canvas

把桌面做成动态仪表盘、交互场景或信息展示屏。用 8 套预设起步，拖动组件调整布局，保存草稿后再决定何时更新屏幕。编辑器、播放服务和桌面客户端无需外部账号或云服务。

[下载客户端与服务端](https://github.com/Mayer6/desktop-canvas/releases/latest) · [8 套预设](presets/) · [服务端与 API](server/) · [桌面客户端](desktop/) · [开发指南](docs/development.md)

![桌面画布的画布库和八套预设](docs/library.webp)

## 选择运行方式

| 使用场景 | 下载 | 保存位置 |
| --- | --- | --- |
| 双击即用，不安装软件 | [单机 HTML](https://github.com/Mayer6/desktop-canvas/releases/download/v0.2.0/desktop-canvas-standalone-0.2.0.html) | 当前浏览器的 IndexedDB |
| 本机编辑、播放，显示真实电脑指标 | [单机桌面应用](https://github.com/Mayer6/desktop-canvas/releases/tag/v0.2.0)，选文件名含 `standalone` 的系统包 | 单机应用的独立配置目录 |
| 一台电脑编辑，多台设备同步播放 | [服务器版](https://github.com/Mayer6/desktop-canvas/releases/download/v0.2.0/desktop-canvas-server-0.2.0.zip)，搭配浏览器或 `client` 客户端 | 服务端 SQLite |

**单机版**内置编辑器、播放界面和全部 8 套预设。打开单个 HTML 文件或解压运行 Desktop Canvas Standalone。无需网络、账号或 Node.js，不启动 HTTP 服务。点「用此预设新建」编辑，保存后点「在本机播放」。浏览器版建议使用常规模式的 Chrome 或 Edge，仪表和图标是示例。清除浏览器数据、换浏览器或移动文件可能使原画布不可见，请提前导出 JSON 备份。

**服务器版**需要 Node.js 22.13 或更高版本。解压服务端包，在解压目录运行 `node dist/server.mjs`。打开 [本机画布库](http://127.0.0.1:4310/#/) 和 [本机播放页](http://127.0.0.1:4310/#/display)。点击「发布到播放端」更新快照。跨机器连接请配置 [HTTPS 和独立令牌](server/README.md#远程播放)。文件名含 `client` 的桌面客户端可以[只读连接该服务](desktop/README.md#连接另一台播放服务)，未指定地址时使用自带的本地服务。

各版本的画布库相互独立。从任一版本导出 JSON，在另一版本中「导入」并保存即可迁移。应用不会把个人画布上传到 GitHub。

## 从源码启动

~~~sh
git clone https://github.com/Mayer6/desktop-canvas.git
cd desktop-canvas
npm ci
npm run build
npm start
~~~

浏览器访问 `http://127.0.0.1:4310`。构建后运行 `npm run standalone` 启动单机桌面应用，或运行 `npm run desktop` 启动服务器版客户端。首次启动桌面应用可能需要下载 Electron 运行时。

## 编辑与播放

- **画布编辑**支持图层排序、组合、吸附、旋转、富文本、图片、静态 HTML、图表和多页面。按 Ctrl/⌘ + S 保存，Ctrl/⌘ + Z 撤销。其他窗口改过同一版时，可以把当前修改另存为副本。
- **发布快照**与草稿分开保存。后续编辑或删除草稿不会改变播放中的画面。重新发布即可替换，点击「停止播放」可以撤回。断线时播放端保留当前画面并重试。
- **本机指标**由桌面应用提供。浏览器里的仪表和桌面图标是示例。桌面播放窗口能显示本机 CPU、内存、磁盘和运行时间，打开常用文件夹前需要确认。未采集的指标保持空缺。
- **显示方式**包括浏览器、独立窗口与全屏。macOS 和 Linux X11 还提供鼠标穿透的桌面层。Windows 和 Wayland 的桌面模式使用全屏窗口。应用不会更改系统壁纸。

![编辑小星的场景、图层与页面属性](docs/editor.webp)

## 数据与许可

单机版不监听端口。服务器版默认仅监听本机。共享电脑上请设置管理令牌。场景只允许内嵌图片和经过过滤的静态 HTML。默认播放器不运行场景脚本，不提交表单。按钮事件和动态变量可由集成方通过渲染器接口提供。

本项目的服务端、客户端和预设画布采用 [MIT 许可证](LICENSE)。第三方组件的许可说明见 [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)。桌面发行包另附 Electron 与 Chromium 许可文件。
