export const standalone = import.meta.env?.MODE === 'standalone';
declare const __OFFLINE_PREVIEWS__: Record<string, string>;
export function previewUrl(id: string): string {
  if (standalone) return __OFFLINE_PREVIEWS__[id] ?? 'data:,';
  return '/previews/' + id + '.webp';
}
