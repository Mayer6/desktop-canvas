import { test as base, expect } from '@playwright/test';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { startServer } from '../../dist/server.mjs';

const test = base.extend({
  endpoint: async ({}, use) => {
    const dir = await mkdtemp(join(tmpdir(), 'canvas-ui-'));
    const server = await startServer({ port: 0, dataDir: dir });
    try {
      await use(server.url);
    } finally {
      await server.close();
      await rm(dir, { recursive: true, force: true });
    }
  },
});
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const getScene = (page) => page.locator('.cv-workspace [data-canvas-element]');
const getJSON = async (page, url) => (await page.request.get(url)).json();

test('所有预设可预览，筛选可恢复，移动设备不水平溢出', async ({ page, endpoint }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(endpoint);
  const { presets } = await getJSON(page, endpoint + '/api/presets');
  await expect(page.locator('.tile')).toHaveCount(presets.length);
  for (const p of presets) {
    await click(page, p.name);
    await expect(page.locator('h1')).toHaveText(p.name);
    await expect(page.locator('.hero-art [data-canvas-element]')).toHaveCount(
      p.scene.elements.length,
    );
    if (p.scene.elements.some((e) => e.type === 'backdrop'))
      await expect(page.locator('.hero-art canvas').first()).toBeVisible();
  }
  await click(page, '小星');
  await click(page, '互动预览');
  await expect(page.locator('.stage [data-kind=companion]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('textbox', { name: '搜索画布' }).fill('头盔');
  await expect(page.locator('.tile')).toHaveCount(
    presets.filter((p) => [p.name, p.kind, p.note].join(' ').includes('头盔')).length,
  );
  await click(page, '清空搜索');
  await expect(page.locator('.tile')).toHaveCount(presets.length);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  expect(errors).toEqual([]);
});

test('从预设编辑，撤销重做，发布独立快照，修改、删除与撤回', async ({
  page,
  context,
  endpoint,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const display = await context.newPage();
  await display.goto(endpoint + '/#/display');
  await expect(display.getByText('等待发布画布')).toBeVisible();
  await page.goto(endpoint);
  await click(page, '用此预设新建');
  await expect(getScene(page)).toHaveCount(5);
  await page.getByLabel('画布名称', { exact: true }).fill('观星台');
  await click(page, '添加矩形');
  await expect(getScene(page)).toHaveCount(6);
  await click(page, '撤销');
  await expect(getScene(page)).toHaveCount(5);
  await click(page, '重做');
  await expect(getScene(page)).toHaveCount(6);
  await click(page, '保存');
  await expect(page.locator('.save-state')).toHaveText('已保存');
  expect((await getJSON(page, endpoint + '/api/display')).canvas).toBeNull();
  await click(page, '发布到播放端');
  await click(page, '确认发布');
  await expect(display.locator('.stage-label')).toHaveText('观星台', { timeout: 10000 });
  await expect(display.locator('.stage [data-canvas-element]')).toHaveCount(6);
  await page.getByLabel('画布名称', { exact: true }).fill('第二版');
  await page.keyboard.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('已保存');
  await click(page, '返回画布库');
  await expect(page.locator('h1')).toHaveText('第二版');
  const saved = await getJSON(page, endpoint + '/api/canvases');
  expect(saved.canvases[0].revision).toEqual(2);
  expect((await getJSON(page, endpoint + '/api/display')).canvas.name).toEqual('观星台');
  await click(page, '删除画布');
  await click(page, '确认删除');
  await expect(page.getByText('还没有保存的画布')).toBeVisible();
  await click(page, '播放端管理');
  await click(page, '停止播放');
  await click(page, '确认停止');
  await expect(display.getByText('等待发布画布')).toBeVisible({ timeout: 10000 });
  expect(errors).toEqual([]);
});

test('导出后导入场景，拒绝错误格式和越界资源', async ({ page, endpoint }) => {
  await page.goto(endpoint);
  await click(page, '极光');
  const pending = page.waitForEvent('download');
  await click(page, '导出 JSON');
  const download = await pending;
  const bytes = await readFile(await download.path());
  const parsed = JSON.parse(bytes.toString('utf8'));
  expect(parsed.elements[0].data.variant).toBe('aurora');
  const upload = (buffer) =>
    page
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: '我的极光.json', mimeType: 'application/json', buffer });
  await upload(Buffer.from('{"version":99}'));
  await expect(page.getByRole('alert')).toContainText('不受支持');
  await upload(bytes);
  await expect(page.getByLabel('画布名称', { exact: true })).toHaveValue('我的极光');
  await click(page, '独立预览');
  await expect(page.locator('.stage [data-kind=backdrop]')).toBeVisible();
  await click(page, '退出预览');
  await click(page, '保存');
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const { canvases } = await getJSON(page, endpoint + '/api/canvases');
  expect(canvases[0].scene).toEqual(parsed);
});

test('不同窗口版本冲突时另存副本，保留两份修改', async ({ page, context, endpoint }) => {
  await page.goto(endpoint);
  await click(page, '新建画布');
  await page.getByLabel('画布名称', { exact: true }).fill('原稿');
  await click(page, '添加文字');
  await click(page, '保存');
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const b = await context.newPage();
  await b.goto(endpoint);
  await b.getByRole('button', { name: /我的画布/ }).click();
  await click(b, '编辑画布');
  await b.getByLabel('画布名称', { exact: true }).fill('来自 B');
  await page.getByLabel('画布名称', { exact: true }).fill('来自 A');
  await click(page, '保存');
  await expect(page.locator('.save-state')).toHaveText('已保存');
  await click(b, '保存');
  await click(b, '保存副本');
  await expect(b.getByLabel('画布名称', { exact: true })).toHaveValue('来自 B 副本');
  const { canvases } = await getJSON(page, endpoint + '/api/canvases');
  expect(canvases.map((c) => c.name).sort()).toEqual(['来自 A', '来自 B 副本']);
});

test('令牌模式下，播放端和编辑端权限分离', async ({ page, context }) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'canvas-identity-'));
  const adminToken = randomBytes(32).toString('hex'),
    viewerToken = randomBytes(32).toString('hex');
  const server = await startServer({ port: 0, dataDir, adminToken, viewerToken });
  try {
    await page.goto(server.url);
    await page.getByLabel('管理令牌').fill(viewerToken);
    await click(page, '连接画布库');
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByLabel('管理令牌').fill(adminToken);
    await click(page, '连接画布库');
    await click(page, '发布到播放端');
    await click(page, '确认发布');
    await expect(page.getByRole('status')).toContainText('已发布');
    const p = await context.newPage();
    await p.goto(server.url + '/#/display');
    await p.getByLabel('播放令牌').fill(viewerToken);
    await click(p, '连接播放端');
    await expect(p.locator('.stage-label')).toHaveText('星环');
    expect(await p.evaluate(() => sessionStorage.getItem('desktop-canvas.admin'))).toBeNull();
    expect(p.url()).not.toContain(viewerToken);
  } finally {
    await server.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
