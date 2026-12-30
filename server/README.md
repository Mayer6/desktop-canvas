# 桌面画布服务端

管理端将草稿保存到 SQLite。点击发布后，所有连接同一服务的播放端读取这一版快照。后续编辑或删除草稿不会改变屏幕上的内容。需要切换画面时再发布一次，需要清屏时撤回发布。

## 在本机使用

从 Releases 下载的服务端包已包含编译成果。在解压目录直接运行 `node dist/server.mjs`，无需安装 npm 依赖。下方构建步骤仅适用于源码仓库。

使用 Node.js 22.13 或更高版本。在仓库根目录运行以下命令。

```sh
npm ci
npm run build
npm start
```

打开 [编辑器](http://127.0.0.1:4310/#/) 或 [播放端](http://127.0.0.1:4310/#/display)。默认服务只监听本机环回地址，未启用令牌时，本机进程都可以读写画布。共享电脑上建议启用令牌。

只需要 API 时，可以用 `npm run build:server` 单独构建。构建结果使用 Node 内置 HTTP 和 SQLite 模块，部分 Node 版本会提示 SQLite 仍为实验功能。部署时保留 `dist/server.mjs` 和同级项目根目录下的 `presets/`。部署完整网页还需 `dist/client/`。运行环境无需另装 npm 依赖。

## 启动配置

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `CANVAS_HOST` | `127.0.0.1` | 监听 IP，可用 `::1` 或 `localhost`。绑定非环回地址时必须设置管理令牌。 |
| `CANVAS_PORT` | `4310` | 未指定时也接受 `PORT`。设为 0 由系统分配空闲端口。 |
| `CANVAS_DATA_DIR` | `~/.desktop-canvas` | 存放 `canvas.sqlite` 和事务辅助文件的独立本地目录。 |
| `CANVAS_ADMIN_TOKEN` | 未设置 | 管理员可编辑、删除、发布、撤回和读取当前画布。 |
| `CANVAS_VIEWER_TOKEN` | 未设置 | 可选的只读令牌，仅可读取当前发布内容。启用时还须设置管理令牌。 |
| `CANVAS_ORIGIN` | 未设置 | HTTPS 反向代理对外的完整来源，例如 `https://canvas.example.org`，不含路径或末尾斜杠。启用时必须设置管理令牌。 |

新建目录在 POSIX 系统上使用 `0700`，数据库使用 `0600`。请使用仅服务账号可写的目录。Windows 上请通过目录 ACL 控制访问。备份前停止所有使用该目录的实例，然后复制整个数据目录。跨机器访问使用 HTTP 接口，避免把 SQLite 放在共享网络盘上。

## 远程播放

建议让服务继续监听 `127.0.0.1`，由同机的 HTTPS 反向代理对外提供访问。请把示例域名换成自己的域名。两个令牌分别生成，采用 32 至 256 位无填充 base64url 字符。请使用安全的配置渠道把管理令牌提供给编辑者，把播放令牌提供给播放设备。不要把令牌写入 URL、仓库、网页构建产物或代理日志。

以下命令会为本次启动生成临时令牌。长期运行时应通过服务管理器或密钥管理工具注入固定值，轮换后需重启服务并更新客户端凭据。

```sh
export CANVAS_ADMIN_TOKEN="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
export CANVAS_VIEWER_TOKEN="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
export CANVAS_ORIGIN=https://canvas.example.org
node dist/server.mjs
```

在已配置 HTTPS 证书的 Nginx 站点中，代理整个站点并保留原始 Host 及 Authorization。

```nginx
location / {
    proxy_pass http://127.0.0.1:4310;
    proxy_set_header Host $http_host;
    proxy_set_header Authorization $http_authorization;
}
```

浏览器访问 `https://canvas.example.org/#/display` 后输入播放令牌。服务对浏览器 API 请求校验 Host 和 Origin，拒绝跨站访问，不依据客户端提供的转发头放宽检查。代理上游使用明文 HTTP，请勿将它直接暴露到公网。

## HTTP API

请求正文为 UTF-8 JSON，设置 `Content-Type: application/json`，正文上限为 512 KiB。启用访问控制后，受保护的接口需要 `Authorization: Bearer <令牌>` 请求头。读取接口也接受 HEAD。

| 方法和路径 | 权限 | 请求与返回 |
| --- | --- | --- |
| `GET /api/health` | 公开 | 返回 `{ok, authRequired}`。 |
| `GET /api/presets` | 公开 | 返回 `{presets: [{id, kind, name, note, scene}]}`。服务启动时核验预设索引、文件 SHA-256、元素数量及场景结构。 |
| `GET /api/canvases` | 管理 | 返回 `{canvases: Canvas[]}`，按更新时间倒序排列。 |
| `POST /api/canvases` | 管理 | 发送 `{name, scene}`，返回 201 和新画布。 |
| `PUT /api/canvases/:id` | 管理 | 发送 `{name, scene, revision}`，返回更新后的画布。 |
| `DELETE /api/canvases/:id?revision=N` | 管理 | 删除对应修订的草稿，成功返回 204。 |
| `POST /api/display` | 管理 | 发送 `{id, revision}`，返回 `{canvas: Canvas}`。 |
| `GET /api/display` | 管理或播放 | 返回 `{canvas: Canvas \| null}`。轮询时可将 ETag 原样放入 `If-None-Match`，内容不变时返回 304。 |
| `DELETE /api/display` | 管理 | 撤回当前快照，返回 `{canvas: null}`，保留草稿。 |

每个 Canvas 包含 `id`、`name`、`revision`、`updatedAt` 和 `scene`。名称去除首尾空白后为 1 到 120 个 Unicode 字符，禁止控制字符。修订号从 1 开始，每次更新递增。时间戳采用 UTC ISO 8601 格式。画布库一次返回全部草稿，最多保存 256 个。每个场景最多 256 KiB、200 个元素、32 个页面和 64 个区域。完整约束见[场景校验器](../client/src/canvas/sceneModel.ts)。

示例请求创建一张空画布。

```json
{
  "name": "日程看板",
  "scene": { "version": 1, "elements": [] }
}
```

错误响应包含可读的 `error` 和稳定的 `code`。无效内容返回 400，缺少或错误令牌返回 401，权限或来源不符返回 403，资源不存在返回 404，方法不支持返回 405，正文过大返回 413，媒体类型不支持返回 415。409 中的 `revision_conflict` 表示另一个编辑者已更新画布，请保留本地修改后重新读取。409 中的 `library_full` 表示库已满，此时仍可更新或删除现有草稿。

## 嵌入应用

`startServer(options)` 只读取传入的配置，不会自动读取 CLI 的环境变量。导入模块不会启动监听。以下示例由应用负责在退出时关闭服务。

```js
import { startServer } from './dist/server.mjs';

const service = await startServer({
  host: '127.0.0.1',
  port: 0,
  dataDir: './local-data',
  adminToken: process.env.CANVAS_ADMIN_TOKEN,
  viewerToken: process.env.CANVAS_VIEWER_TOKEN,
});
console.log(service.url);
process.once('SIGINT', () => void service.close());
```

执行 `npm test -- server/index.test.ts` 可独立运行接口、并发与权限测试。测试使用临时数据目录和系统分配的端口。
