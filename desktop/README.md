# 桌面客户端

下载桌面发行包后请完整解压。macOS 打开 `Desktop Canvas.app`，Windows 运行 `Desktop Canvas.exe`，Linux 运行 `./desktop-canvas`。发行包已自带服务端和界面，下面的 npm 命令用于源码开发。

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

桌面应用内置一个仅监听回环地址的服务，端口由系统自动分配。独立运行无需事先执行 `npm start`。应用将作品保存在 Electron 用户数据目录的 `canvases/canvas.sqlite`。指定 `CANVAS_DESKTOP_DATA_DIR` 可以切换应用数据目录。重启前请退出已经打开的实例，同一数据目录只运行一个实例。

## 窗口和退出

| 操作 | macOS | Windows 和 Linux |
| --- | --- | --- |
| 打开编辑器 | ⌘⇧E | Ctrl+Shift+E |
| 打开交互播放窗口 | ⌘⇧D | Ctrl+Shift+D |
| 在桌面展示 | ⌘⇧B | Ctrl+Shift+B |
| 退出全屏 | Esc | Esc |

快捷键只在应用内生效。「画布 → 停止展示」会关闭播放窗口，已发布版本保持不变。要撤下已发布的内容，请在画布库中停止播放。

macOS 和 Linux X11 使用 [Electron 桌面窗口](https://www.electronjs.org/docs/latest/api/structures/base-window-options)。桌面层忽略鼠标事件，不绘制文件夹入口，关闭编辑器会一同关闭桌面层。窗口管理器可能影响层级和可见性。Windows 和 Wayland 使用普通全屏窗口。上述模式都不会修改系统壁纸、隐藏原有图标或安装常驻服务。需要与画布互动时，请选择播放窗口。

## 连接另一台播放服务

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
```

第二条命令需要已经构建的应用和图形会话。它会用临时数据目录依次启动编辑器、本地播放端及连接独立回环服务的只读播放端，验证导出、场景隔离、实时指标、重启恢复和发布读取。测试会自动关闭窗口并清理临时数据，不会开启桌面层。
