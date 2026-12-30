// Convert the project SVG to native app icons. No file paths or metadata
// from the build machine are inserted into the PNG payloads.
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile, readFile } from 'node:fs/promises';

const svg = await readFile('client/public/icon.svg', 'utf8');
const dir = 'desktop/icons';
await mkdir(dir, { recursive: true });
const executablePath = process.env.CHROME_PATH;
const browser = await chromium.launch({
  executablePath,
  channel: executablePath || existsSync(chromium.executablePath()) ? undefined : 'chrome',
});
const parts = new Map();
try {
  const page = await browser.newPage();
  for (const size of [16, 32, 48, 64, 128, 256, 512, 1024]) {
    const png = await page.evaluate(
      async ({ svg, size }) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const image = new Image();
        image.src =
          'data:image/svg+xml,' +
          encodeURIComponent(
            svg.replace('width="64" height="64"', 'width="' + size + '" height="' + size + '"'),
          );
        await image.decode();
        canvas.getContext('2d').drawImage(image, 0, 0, size, size);
        return canvas.toDataURL('image/png').split(',')[1];
      },
      { svg, size },
    );
    parts.set(size, Buffer.from(png, 'base64'));
  }
} finally {
  await browser.close();
}
await writeFile(dir + '/canvas.png', parts.get(512));
const sizes = [16, 32, 48, 64, 128, 256];
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let pos = header.length;
for (const [i, size] of sizes.entries()) {
  const off = 6 + i * 16;
  header[off] = header[off + 1] = size % 256;
  header.writeUInt16LE(1, off + 4);
  header.writeUInt16LE(32, off + 6);
  header.writeUInt32LE(parts.get(size).length, off + 8);
  header.writeUInt32LE(pos, off + 12);
  pos += parts.get(size).length;
}
await writeFile(dir + '/canvas.ico', Buffer.concat([header, ...sizes.map((s) => parts.get(s))]));
function chunk(tag, data) {
  const h = Buffer.alloc(8);
  h.write(tag);
  h.writeUInt32BE(8 + data.length, 4);
  return Buffer.concat([h, data]);
}
const icons = [
  ['icp4', 16],
  ['icp5', 32],
  ['icp6', 64],
  ['ic07', 128],
  ['ic08', 256],
  ['ic09', 512],
  ['ic10', 1024],
];
await writeFile(
  dir + '/canvas.icns',
  chunk('icns', Buffer.concat(icons.map(([tag, s]) => chunk(tag, parts.get(s))))),
);
