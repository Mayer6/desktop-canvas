# 桌面画布 · Desktop Canvas

把桌面做成动态仪表盘、交互场景或信息展示屏。用 8 套预设起步，拖动组件调整布局，保存草稿后再决定何时更新屏幕。编辑器、播放服务和桌面客户端无需外部账号或云服务。

[下载客户端与服务端](https://github.com/Mayer6/desktop-canvas/releases/latest) · [8 套预设](presets/) · [服务端与 API](server/) · [桌面客户端](desktop/) · [开发指南](docs/development.md)

![桌面画布的画布库和八套预设](docs/library.webp)

## 选择运行方式

**在一台电脑上编辑并展示**

从 [Releases](https://github.com/Mayer6/desktop-canvas/releases) 下载对应系统的桌面包，解压后打开 Desktop Canvas。桌面应用自带本机服务。选择「用此预设新建」，编辑后点击「发布到播放端」，再从右上角「播放端管理」打开播放窗口。

**用浏览器编辑，在不同屏幕播放**

安装 Node.js 22.13 或更高版本，解压服务端包，在解压目录运行 `node dist/server.mjs`。打开 [本机画布库](http://127.0.0.1:4310/#/) 和 [本机播放页](http://127.0.0.1:4310/#/display)。跨机器连接请先配置 [HTTPS 和独立令牌](server/README.md#远程播放)。桌面客户端也可以[只读连接该服务](desktop/README.md#连接另一台播放服务)。

两种方式默认使用各自的画布库。要迁移作品，在原画布库导出 JSON，在目标画布库「导入」并保存。应用里的「发布」只更新当前服务的播放快照，不会上传到 GitHub。

## 从源码启动

~~~sh
git clone https://github.com/Mayer6/desktop-canvas.git
cd desktop-canvas
npm ci
npm run build
npm start
~~~

浏览器访问 `http://127.0.0.1:4310`。如果只想使用桌面应用，构建后直接运行 `npm run desktop`。首次启动桌面应用可能需要下载 Electron 运行时。

## 编辑与播放

- **画布编辑**支持图层排序、组合、吸附、旋转、富文本、图片、静态 HTML、图表和多页面。按 Ctrl/⌘ + S 保存，Ctrl/⌘ + Z 撤销。其他窗口改过同一版时，可以把当前修改另存为副本。
- **发布快照**与草稿分开保存。后续编辑或删除草稿不会改变播放中的画面。重新发布即可替换，点击「停止播放」可以撤回。断线时播放端保留当前画面并重试。
- **本机指标**由桌面应用提供。浏览器里的仪表和桌面图标是示例。桌面播放窗口能显示本机 CPU、内存、磁盘和运行时间，打开常用文件夹前需要确认。未采集的指标保持空缺。
- **显示方式**包括浏览器、独立窗口与全屏。macOS 和 Linux X11 还提供鼠标穿透的桌面层。Windows 和 Wayland 的桌面模式使用全屏窗口。应用不会更改系统壁纸。

![编辑小星的场景、图层与页面属性](docs/editor.webp)

## 数据与许可

默认服务仅监听本机。共享电脑上请设置管理令牌。场景只允许内嵌图片和经过过滤的静态 HTML。默认播放器不运行场景脚本，不提交表单。按钮事件和动态变量可由集成方通过渲染器接口提供。

本项目的服务端、客户端和预设画布采用 [MIT 许可证](LICENSE)。第三方组件的许可说明见 [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)。桌面发行包另附 Electron 与 Chromium 许可文件。
