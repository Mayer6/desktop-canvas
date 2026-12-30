import { isCanvasImage } from './canvas/image';
import type { CanvasScene } from './canvas/scene';
export type WallpaperElementType = 'text' | 'image' | 'frame';

export type WallpaperElement = {
  id: string;
  type: WallpaperElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  url: string;
  font_size: number;
  color: string;
};

export type WallpaperCanvas = {
  id: string;
  name: string;
  revision: number;
  elements: WallpaperElement[];
  scene?: CanvasScene;
  created_at: string;
  updated_at: string;
  shared: false;
};

export class WallpaperValidationError extends Error {}

const elementID = /^[A-Za-z0-9_-]{1,64}$/;
const colors = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;

export function canvasElement(id: string, type: WallpaperElementType): WallpaperElement {
  return {
    id,
    type,
    x: 10,
    y: 10,
    width: 30,
    height: 20,
    text: '',
    url: '',
    font_size: type === 'text' ? 32 : 0,
    color: type === 'text' ? '#ffffff' : '',
  };
}

function finitePercent(value: unknown, name: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100)
    throw new WallpaperValidationError(`${name}需要为 0–100 的百分比`);
  return value;
}

export function validateElement(element: WallpaperElement) {
  if (!elementID.test(element.id)) throw new WallpaperValidationError('元素标识无效');
  if (!['text', 'image', 'frame'].includes(element.type))
    throw new WallpaperValidationError('元素类型无效');
  const x = finitePercent(element.x, '横向位置');
  const y = finitePercent(element.y, '纵向位置');
  const width = finitePercent(element.width, '宽度');
  const height = finitePercent(element.height, '高度');
  if (width <= 0 || height <= 0 || x + width > 100 || y + height > 100)
    throw new WallpaperValidationError('元素需要完整处于画布范围内');
  if (element.type === 'text') {
    if (
      !element.text ||
      element.text.length > 4096 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(element.text) ||
      element.url !== ''
    )
      throw new WallpaperValidationError('文字内容无效');
    if (
      !Number.isFinite(element.font_size) ||
      element.font_size < 6 ||
      element.font_size > 300 ||
      !Number.isInteger(element.font_size)
    )
      throw new WallpaperValidationError('字号需要为 6–300');
    if (!colors.test(element.color)) throw new WallpaperValidationError('颜色仅支持十六进制值');
  } else if (
    element.type !== 'image' ||
    !isCanvasImage(element.url) ||
    element.text !== '' ||
    element.font_size !== 0 ||
    element.color !== ''
  ) {
    throw new WallpaperValidationError('仅支持内嵌图片和文字');
  }
  return { ...element };
}

export function validateCanvasDraft(name: unknown, elements: WallpaperElement[]) {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 120 ||
    /[\u0000-\u001f\u007f]/.test(name)
  )
    throw new WallpaperValidationError('画布名称需要为 1–120 个可显示字符');
  if (!Array.isArray(elements) || elements.length > 100)
    throw new WallpaperValidationError('画布最多包含 100 个元素');
  const seen = new Set<string>();
  const validated = elements.map((element) => {
    if (seen.has(element.id)) throw new WallpaperValidationError('元素标识重复');
    seen.add(element.id);
    return validateElement(element);
  });
  return { name: name.trim(), elements: validated };
}
