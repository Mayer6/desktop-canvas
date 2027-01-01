# 桌面客户端

下载桌面发行包后请完整解压。下面的 npm 命令仅用于源码开发。

| 版本 | macOS | Windows | Linux |
| --- | --- | --- | --- |
| 单机版 | Desktop Canvas Standalone.app | Desktop Canvas Standalone.exe | `./desktop-canvas-standalone` |
| 服务器版客户端 | Desktop Canvas.app | Desktop Canvas.exe | `./desktop-canvas` |

## 单机版

打开应用，选择预设，点击「在本机播放」并确认。也可选择「用此预设新建」，编辑保存后再播放。编辑器和播放窗口共享同一台电脑的画布库，重新打开应用仍可使用上一次保存的作品。菜单中的「画布 → 在桌面展示」可切换显示方式。

单机版直接从应用内载入界面和预设，不启动 HTTP 服务，也不使用远程地址或服务器令牌。画布通过 IndexedDB 保存在应用数据目录 `Desktop Canvas Standalone` 的持久化分区中。单机应用、浏览器单文件版、服务器版客户端和远程服务各自保存作品。迁移和备份请用「导出 JSON」，然后在目标版本导入并保存。

~~~sh
npm ci
npm run build:standalone
npm run standalone
~~~

从源码直接恢复上次的本机播放窗口可执行 `npm run standalone -- --display`。要使用桌面展示模式可执行 `npm run standalone -- --wallpaper`。源码安装初次下载 Electron 需要联网，已打包的单机版无需安装 Node.js 或另外下载运行时。

## 服务器版客户端

在仓库根目录安装依赖、构建应用并启动编辑器。

```sh
npm ci
npm run build
npm run desktop
```

选择一张预设，点击「发布到播放端」，再通过「画布」菜单打开播放窗口。也可以直接启动以下模式。

| 命令 | 行为 |
| --- | --- |
| `npm run desktop` | 打开画布库和编辑器 |
| `npm run display` | 打开交互播放窗口，读取上次发布的场景 |
| `npm run wallpaper` | 在支持桌面背景窗口的系统上打开编辑器和被动展示层，其他系统进入全屏播放 |

服务器版客户端内置一个仅监听回环地址的服务，端口由系统自动分配。独立运行无需事先执行 `npm start`。应用将作品保存在 Electron 用户数据目录的 `canvases/canvas.sqlite`。指定 `CANVAS_DESKTOP_DATA_DIR` 可以切换应用数据目录。重启前请退出已经打开的实例，同一数据目录只运行一个实例。

## 窗口和退出

| 操作 | macOS | Windows 和 Linux |
| --- | --- | --- |
| 打开编辑器 | ⌘⇧E | Ctrl+Shift+E |
| 打开交互播放窗口 | ⌘⇧D | Ctrl+Shift+D |
| 在桌面展示 | ⌘⇧B | Ctrl+Shift+B |
| 退出全屏 | Esc | Esc |

快捷键只在应用内生效。「画布 → 停止展示」会关闭播放窗口，已发布版本保持不变。要删除播放快照，请在画布库的「本机播放管理」或「播放端管理」中停止播放。

macOS 和 Linux X11 使用 [Electron 桌面窗口](https://www.electronjs.org/docs/latest/api/structures/base-window-options)。桌面层忽略鼠标事件，不绘制文件夹入口，关闭编辑器会一同关闭桌面层。窗口管理器可能影响层级和可见性。Windows 和 Wayland 使用普通全屏窗口。上述模式都不会修改系统壁纸、隐藏原有图标或安装常驻服务。需要与画布互动时，请选择播放窗口。

## 连接另一台播放服务

此功能仅适用于服务器版客户端。

设置 `CANVAS_REMOTE_URL` 和 `CANVAS_REMOTE_VIEWER_TOKEN` 后重启。URL 仅填写 HTTPS 来源，可以带端口。只读令牌应与独立服务的 `CANVAS_VIEWER_TOKEN` 一致，请通过受控环境提供，避免写进仓库、命令历史或启动参数。仅允许回环地址使用 HTTP。本机开发时，可以在另一个终端运行独立服务，再执行以下命令。

```sh
CANVAS_REMOTE_URL=http://127.0.0.1:4310 npm run display
```

此模式仍从本地加载界面。主进程只会向配置的来源请求 `GET /api/display`，拒绝重定向，且仅将校验后的场景交给播放器。远端作品由对应服务器的网页编辑器管理，桌面编辑器中的本地作品单独保存。

## 本机信息

播放窗口可显示本机 CPU、内存、磁盘空间和运行时间。GPU、网速等未采集的读数保留缺省状态。演示数据只用于设计预览。本机采样不会上传，主进程也不会扫描桌面文件。文件夹入口来自固定的系统位置，双击后需确认才会在本机文件管理器中打开。画布不能传入自定义命令或文件路径。

## 验证

```sh
node --test desktop/host.check.mjs
node desktop/smoke.mjs
node desktop/standalone-smoke.mjs
```

后两条命令需要已构建的应用和图形会话。第二条验证服务器版的编辑器、本地播放端与独立服务的只读播放端。第三条验证单机版的本地协议、JSON 导出、实时指标、双窗口播放和重启恢复。设置 `CANVAS_PACKAGED_EXECUTABLE` 为打包版可执行文件的绝对路径，还可以直接验证单机发行包。测试使用临时配置，结束后清理，不会开启桌面层。
