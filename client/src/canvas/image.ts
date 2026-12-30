// Scenes travel as a single JSON document. Never fetch an image supplied by an
// imported document. Encoded files are small enough to fit a 256 KiB scene.
export const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const maxImageBytes = 160 * 1024;

function rasterSize(bytes: Uint8Array, type: string): [number, number] | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (start: number, length: number) =>
    String.fromCharCode(...bytes.subarray(start, start + length));
  if (bytes.length < 16) return;
  if (
    type === 'image/png' &&
    bytes.length >= 33 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    tag(12, 4) === 'IHDR'
  )
    return [view.getUint32(16), view.getUint32(20)];
  if (type === 'image/gif' && /^GIF8[79]a$/.test(tag(0, 6)))
    return [view.getUint16(6, true), view.getUint16(8, true)];
  if (type === 'image/webp' && bytes.length >= 30 && tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP') {
    switch (tag(12, 4)) {
      case 'VP8X':
        return [1 + (view.getUint32(24, true) & 0xffffff), 1 + (view.getUint32(26, true) >>> 8)];
      case 'VP8L': {
        if (bytes[20] !== 0x2f) return;
        const sizes = view.getUint32(21, true);
        return [(sizes & 0x3fff) + 1, ((sizes >>> 14) & 0x3fff) + 1];
      }
      case 'VP8 ':
        if (tag(23, 3) === '\x9d\x01\x2a')
          return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
    }
  }
  if (type === 'image/jpeg' && view.getUint16(0) === 0xffd8) {
    let cursor = 2;
    while (cursor + 4 < bytes.length && bytes[cursor] === 0xff) {
      if (bytes[cursor + 1] === 0xff) {
        cursor++;
        continue;
      }
      const marker = bytes[cursor + 1],
        length = view.getUint16(cursor + 2);
      if (marker === 0xda || marker === 0xd9 || length < 2 || cursor + length + 2 > bytes.length)
        return;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8)
        return [view.getUint16(cursor + 7), view.getUint16(cursor + 5)];
      cursor += 2 + length;
    }
  }
}

function withinBounds(bytes: Uint8Array, type: string, maxPixels: number): boolean {
  const size = rasterSize(bytes, type);
  return (
    !!size &&
    size[0] > 0 &&
    size[1] > 0 &&
    Math.max(...size) <= 8192 &&
    size[0] * size[1] <= maxPixels
  );
}

export function isCanvasImage(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4 * Math.ceil(maxImageBytes / 3) + 24)
    return false;
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) return false;
  try {
    const binary = atob(match[2]);
    if (binary.length > maxImageBytes) return false;
    const bytes = Uint8Array.from(binary, (v) => v.charCodeAt(0));
    return withinBounds(bytes, match[1], 16_777_216);
  } catch {
    return false;
  }
}

// Decode only local files. Larger files are resized in memory, never uploaded
// separately. Preserve the original bytes for small files, including animation.
export async function readCanvasImage(file: File): Promise<string> {
  if (!imageTypes.some((type) => type === file.type))
    throw new Error('请选择 PNG、JPEG、WebP 或 GIF 图片');
  if (!file.size || file.size > 12 * 1024 * 1024) throw new Error('请选择 12 MB 以内的图片');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!withinBounds(bytes, file.type, 32_000_000)) throw new Error('图片格式不符或尺寸过大');
  const bitmap = await createImageBitmap(file);
  try {
    if (file.size <= maxImageBytes && bitmap.width * bitmap.height <= 16_777_216) {
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 8192)
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      return 'data:' + file.type + ';base64,' + btoa(binary);
    }
    if (file.type === 'image/gif') throw new Error('动态图请先压缩到 160 KB 以内');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('此浏览器不支持图片缩放');
    for (const longest of [1920, 1440, 1080, 800, 560, 360]) {
      const ratio = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/webp', 0.8);
      if (isCanvasImage(url)) return url;
    }
    throw new Error('图片仍然太大，请选择更小的文件');
  } finally {
    bitmap.close();
  }
}
