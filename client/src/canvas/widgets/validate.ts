// Shared by the browser, the desktop player and the server.
const variants: Record<string, string[]> = {
  desktop_icons: ['hex', 'glass', 'list', 'plain'],
  system_monitor: ['ring', 'cards', 'terminal', 'mini', 'graph', 'visor', 'radar', 'arcs'],
  backdrop: ['deepspace', 'sky', 'aurora', 'scanline', 'warp', 'hologrid'],
};
const isNum = (v: unknown, a: number, b: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const isStr = (v: unknown, n: number) =>
  typeof v === 'string' &&
  [...v].length <= n &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);

export function validWidgetData(type: string, data: unknown): boolean {
  if (data === undefined) return true;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const d = data as Record<string, unknown>;
  for (const [k, v] of Object.entries(d)) {
    switch (k) {
      case 'variant':
        if (!variants[type]?.includes(v as string)) return false;
        break;
      case 'accent':
        if (
          type === 'companion' ||
          type === 'mode_switch' ||
          typeof v !== 'string' ||
          (v !== 'mode' && !/^#[0-9a-f]{6}$/i.test(v))
        )
          return false;
        break;
      case 'size':
        if (type !== 'desktop_icons' || !isNum(v, 24, 96)) return false;
        break;
      case 'label':
        if (type !== 'desktop_icons' || typeof v !== 'boolean') return false;
        break;
      case 'title':
        if (type !== 'system_monitor' || !isStr(v, 24)) return false;
        break;
      case 'motion':
        if (type !== 'backdrop' || (v !== 'low' && v !== 'full')) return false;
        break;
      case 'character':
        if (type !== 'companion' || v !== 'xiaoxing') return false;
        break;
      case 'name':
        if (type !== 'companion' || !isStr(v, 12)) return false;
        break;
      case 'lines':
        if (
          type !== 'companion' ||
          !Array.isArray(v) ||
          v.length > 30 ||
          v.some((x) => !isStr(x, 60))
        )
          return false;
        break;
      case 'greet':
      case 'system_alerts':
        if (type !== 'companion' || typeof v !== 'boolean') return false;
        break;
      case 'break_minutes':
        if (type !== 'companion' || !isNum(v, 0, 180)) return false;
        break;
      case 'scale':
        if (type !== 'companion' || !isNum(v, 0.5, 1.8)) return false;
        break;
      case 'glyphs':
        if (type !== 'hud_overlay' || typeof v !== 'boolean') return false;
        break;
      case 'work_color':
      case 'play_color':
        if (type !== 'mode_switch' || typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v))
          return false;
        break;
      case 'auto':
        if (type !== 'mode_switch' || typeof v !== 'boolean') return false;
        break;
      case 'work_start':
      case 'work_end':
        if (type !== 'mode_switch' || !Number.isInteger(v) || !isNum(v, 0, 24)) return false;
        break;
      default:
        return false;
    }
  }
  return true;
}
