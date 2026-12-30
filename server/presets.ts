import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateScene } from '../client/src/canvas/sceneModel';

// The index is part of the distribution. Never serve an unindexed file or let
// a request control the path. A partial or inconsistent installation fails fast.
export function loadPresets(directory: string) {
  const index = JSON.parse(readFileSync(join(directory, 'index.json'), 'utf8'));
  if (!Array.isArray(index) || !index.length) throw new Error('预设索引为空或格式错误');
  const ids = new Set<string>();
  return index.map((item) => {
    const { id, name, kind, note, file, elements, sha256 } = item;
    if (
      ![id, name, kind, note, file].every((field) => typeof field === 'string') ||
      !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) ||
      file !== `scenes/${id}.json` ||
      ids.has(id)
    )
      throw new Error('预设索引包含重复或无效的项目');
    ids.add(id);
    const bytes = readFileSync(join(directory, file));
    if (createHash('sha256').update(bytes).digest('hex') !== sha256)
      throw new Error(`预设文件校验失败 ${id}`);
    const scene = validateScene(JSON.parse(bytes.toString('utf8')));
    if (elements !== scene.elements.length) throw new Error(`预设元素数量与索引不符 ${id}`);
    return { id, name, kind, note, scene };
  });
}
