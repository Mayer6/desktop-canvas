import { randomUUID } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type { CanvasScene } from '../client/src/canvas/scene';

// The library endpoint returns whole scenes, each up to 256 KiB. Bound its
// worst-case size even when several editors create drafts at once.
const maxDrafts = 256;

export interface Draft {
  name: string;
  scene: CanvasScene;
}

export interface Canvas extends Draft {
  id: string;
  revision: number;
  updatedAt: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function unpack(row: Record<string, SQLOutputValue>): Canvas {
  return {
    id: String(row.id),
    name: String(row.name),
    revision: Number(row.revision),
    updatedAt: String(row.updatedAt),
    scene: JSON.parse(String(row.scene)) as CanvasScene,
  };
}

// Every write, including the comparison with the current revision, is one
// SQLite statement. Separate desktop and server processes may share this file.
export class CanvasStore {
  private readonly db: DatabaseSync;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const file = join(dataDir, 'canvas.sqlite');
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const path = file + suffix;
      const existing = lstatSync(path, { throwIfNoEntry: false });
      if (!existing) continue;
      if (!existing.isFile() || existing.nlink !== 1)
        throw new Error('数据文件必须为独立的普通文件');
      if (process.platform !== 'win32' && existing.mode & 0o077) chmodSync(path, 0o600);
    }
    this.db = new DatabaseSync(file);
    try {
      // Set this before SQLite creates its WAL and shared-memory files.
      if (process.platform !== 'win32') chmodSync(file, 0o600);
      this.db.exec(`
        PRAGMA busy_timeout = 3000;
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = FULL;
        CREATE TABLE IF NOT EXISTS canvases (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          revision INTEGER NOT NULL CHECK (revision > 0),
          updatedAt TEXT NOT NULL,
          scene TEXT NOT NULL
        ) STRICT;
        CREATE TABLE IF NOT EXISTS display (
          slot INTEGER PRIMARY KEY CHECK (slot = 1),
          id TEXT NOT NULL,
          name TEXT NOT NULL,
          revision INTEGER NOT NULL,
          updatedAt TEXT NOT NULL,
          scene TEXT NOT NULL
        ) STRICT;
      `);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close() {
    this.db.close();
  }

  list() {
    return this.db
      .prepare('SELECT * FROM canvases ORDER BY updatedAt DESC, rowid DESC')
      .all()
      .map(unpack);
  }

  create({ name, scene }: Draft) {
    const row = this.db
      .prepare(
        `
      INSERT INTO canvases (id, name, revision, updatedAt, scene)
      SELECT ?, ?, 1, ?, ? WHERE (SELECT count(*) FROM canvases) < ? RETURNING *
    `,
      )
      .get(randomUUID(), name, new Date().toISOString(), JSON.stringify(scene), maxDrafts);
    if (!row) throw new ApiError(409, 'library_full', '画布库已满，请先导出并删除不用的画布');
    return unpack(row);
  }

  update(id: string, revision: number, { name, scene }: Draft) {
    const row = this.db
      .prepare(
        `
      UPDATE canvases SET name = ?, revision = revision + 1, updatedAt = ?, scene = ?
      WHERE id = ? AND revision = ? RETURNING *
    `,
      )
      .get(name, new Date().toISOString(), JSON.stringify(scene), id, revision);
    if (!row) this.mismatch(id);
    return unpack(row);
  }

  remove(id: string, revision: number) {
    const result = this.db
      .prepare('DELETE FROM canvases WHERE id = ? AND revision = ?')
      .run(id, revision);
    if (!result.changes) this.mismatch(id);
  }

  // No foreign key to the draft. Editing or deleting it cannot silently change
  // what another screen is showing. A stale publish leaves the old slot intact.
  publish(id: string, revision: number) {
    const row = this.db
      .prepare(
        `
      INSERT OR REPLACE INTO display (slot, id, name, revision, updatedAt, scene)
      SELECT 1, id, name, revision, updatedAt, scene FROM canvases
      WHERE id = ? AND revision = ? RETURNING *
    `,
      )
      .get(id, revision);
    if (!row) this.mismatch(id);
    return unpack(row);
  }

  current() {
    const row = this.db.prepare('SELECT * FROM display WHERE slot = 1').get();
    return row ? unpack(row) : null;
  }

  unpublish() {
    this.db.exec('DELETE FROM display');
  }

  private mismatch(id: string): never {
    if (!this.db.prepare('SELECT 1 FROM canvases WHERE id = ?').get(id))
      throw new ApiError(404, 'not_found', '画布不存在或已被删除');
    throw new ApiError(
      409,
      'revision_conflict',
      '画布已在其他窗口更新，请先保留本地修改再重新加载',
    );
  }
}
