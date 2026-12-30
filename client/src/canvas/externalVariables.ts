import { canvasVariable, type CanvasVariables } from './scene';

// Sanitization is not authorization. The caller/source bridge must first bind
// authenticated viewer + explicit workspace owner + device and project ONLY
// allowed fields. No API fetching or DTO-to-variable implicit spreading here.
export function existingSceneVariables(
  projected: CanvasVariables,
  now = Date.now(),
): CanvasVariables {
  const out: Record<string, CanvasVariables[string]> = Object.create(null);
  let total = 0;
  for (const [path, v] of Object.entries(projected).slice(0, 256)) {
    const value = canvasVariable(projected, path, now);
    if (value === undefined) continue;
    try {
      const size = new TextEncoder().encode(JSON.stringify(value)).length;
      if (size > 16384 || total + size > 65536) continue;
      total += size;
      out[path] = { ...v, value: structuredClone(value) };
    } catch {
      /* non-JSON data is unavailable, never coerce credentials/objects */
    }
  }
  return out;
}
