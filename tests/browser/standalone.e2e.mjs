import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
test('单文件在断网时能保存、重新打开、播放与导出', async ({ page, context }) => {
  await context.setOffline(true);
  const errors = [];
  context.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  const url = pathToFileURL(resolve('dist/standalone/index.html')).href;
  await page.goto(url);
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await expect(page.locator('.local-badge')).toHaveText('单机版');
  await expect(page.locator('.thumb img')).toHaveCount(8);
  expect(
    await page.evaluate(async () => {
      await Promise.all(Array.from(document.images, (i) => i.decode()));
      return Array.from(document.images, (i) => i.src.startsWith('data:')).every(Boolean);
    }),
  ).toBe(true);
  await click('小星');
  await click('用此预设新建');
  await page.getByLabel('画布名称', { exact: true }).fill('离线草稿');
  await click('添加矩形');
  await click('保存');
  await expect(page.locator('.save-state')).toContainText('已保存');
  await page.reload();
  await page.getByRole('button', { name: /我的画布/ }).click();
  await expect(page.locator('h1')).toHaveText('离线草稿');
  const pending = page.waitForEvent('download');
  await click('导出 JSON');
  const scene = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
  expect(scene.elements.length).toBe(5);
  await click('在本机播放');
  await click('确认播放');
  await expect(page.locator('.stage-label')).toHaveText('离线草稿');
  await page.reload();
  await expect(page.locator('.stage [data-kind=companion]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('游戏插槽由用户启动，导出时不携带来源', async ({ page }) => {
  const { createServer } = await import('node:http');
  const { once } = await import('node:events');
  const local = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html><body><button onclick="this.textContent=123">本地测试</button></body></html>');
  });
  local.listen(0, '127.0.0.1');
  await once(local, 'listening');
  try {
    const source = 'http://127.0.0.1:' + local.address().port + '/index.html';
    const click = (name) => page.getByRole('button', { name, exact: true }).click();
    await page.goto(pathToFileURL(resolve('dist/standalone/index.html')).href);
    await click('网页游戏');
    await click('插槽 2');
    await page.getByLabel('游戏网址', { exact: true }).fill(source);
    await click('新建游戏画布');
    const pending = page.waitForEvent('download');
    await click('导出 JSON');
    const text = await readFile(await (await pending).path(), 'utf8');
    expect(text).not.toContain(source);
    expect(JSON.parse(text).elements[0].data).toEqual({ slot: '2' });
    await click('在本机播放');
    await click('确认播放');
    await expect(page.getByRole('button', { name: '启动游戏' })).toBeVisible();
    await expect(page.locator('.game-surface iframe')).toHaveCount(0);
    await click('启动游戏');
    const frame = page.frameLocator('.game-surface iframe');
    await frame.getByText('本地测试').click();
    await expect(frame.getByText('123')).toBeVisible();
    await click('退出游戏');
    await expect(page.locator('.game-surface iframe')).toHaveCount(0);
  } finally {
    local.close();
    local.closeAllConnections();
  }
});
