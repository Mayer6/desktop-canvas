# 预设画布

每份 JSON 都是可以单独导入编辑器的 `CanvasScene v1` 文件。[索引](index.json) 保存显示名称、说明、相对路径、元素数量和 SHA-256。8 套画布共 42 个元素，均使用本地渲染组件。预设不会随个人草稿保存或发布而修改。

| 画布 | 场景 |
| --- | --- |
| [星环](scenes/scifi-ring.json) | 深空背景、中央仪表、负载曲线和信息卡 |
| [终端](scenes/scifi-terminal.json) | 扫描线、列表图标和字符终端 |
| [极光](scenes/scifi-aurora.json) | 流动极光、玻璃图标和迷你状态卡 |
| [头盔视角 · 战术](scenes/hud-tactical.json) | 面罩准星、弧形仪表、雷达和工作 / 娱乐模式 |
| [头盔视角 · 跃迁](scenes/hud-warp.json) | 跃迁流光和两侧仪表 |
| [头盔视角 · 雷达](scenes/hud-radar.json) | 以处理器核心负载驱动雷达光点 |
| [星舰舰桥](scenes/hud-bridge.json) | 网格地面、主仪表与雷达 |
| [小星](scenes/companion-xiaoxing.json) | 昼夜草地上的互动角色，支持点击、拖动和休息提醒 |

## 加入新预设

1. 在编辑器里导出 JSON，放入 `presets/scenes/<id>.json`。标识使用小写英文字母、数字和短横线，首字符必须是字母或数字。
2. 在 `presets/index.json` 数组追加一个对象，填写 `id`、`kind`、`name` 和 `note`。
3. 在仓库根目录运行 `npm run presets:index`，更新路径、元素数和文件校验值。运行 `npm run presets:check` 和 `npm test` 校验。
4. 用 `npm run previews` 生成缩略图，重新构建并重启服务。手工制作缩略图时使用 960 × 540 WebP，文件名与标识相同，放入 `client/public/previews/`。

元素坐标与宽高使用相对于父容器的百分比，页面尺寸使用像素。每个场景最大 256 KiB，最多 200 个元素。图片以 data URL 内嵌，单张图片在 Base64 编码前最大 160 KiB。
