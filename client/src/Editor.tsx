import { standalone } from './edition';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Gamepad2,
  CopyPlus,
  Download,
  Expand,
  Radio,
  Redo2,
  Save,
  Undo2,
} from 'lucide-react';
import { RichSceneEditor } from './canvas/RichSceneEditor';
import {
  changeCanvas,
  undoCanvas,
  redoCanvas,
  type CanvasScene,
  type SceneHistory,
} from './canvas/scene';
import { api, ApiError, downloadScene, host, message, type CanvasDoc, type Content } from './api';
import { GameManager } from './GameManager';
import { Stage } from './Player';
import { Modal } from './ui';

type Props = {
  initial: Content;
  original?: CanvasDoc;
  published: CanvasDoc | null;
  onSaved: (item: CanvasDoc) => void;
  onBack: () => void;
  onPublish: (item: CanvasDoc) => Promise<void>;
  report: (text: string, error?: boolean) => void;
};

export default function Editor({
  initial,
  original,
  published,
  onSaved,
  onBack,
  onPublish,
  report,
}: Props) {
  const [document, setDocument] = useState(original);
  const [name, setName] = useState(initial.name);
  const [history, setHistory] = useState<SceneHistory>(() => ({
    past: [],
    present: structuredClone(initial.scene),
    future: [],
  }));
  const [busy, setBusy] = useState(false);
  const [valid, setValid] = useState(true);
  const [confirm, setConfirm] = useState<'games' | 'leave' | 'publish' | 'conflict' | null>(null);
  const [preview, setPreview] = useState(false);
  const closePreview = useCallback(() => setPreview(false), []);
  const last = useRef<{ key?: string; at: number }>({ at: 0 });
  const current = { name, scene: history.present };
  const dirty =
    !document ||
    name !== document.name ||
    JSON.stringify(history.present) !== JSON.stringify(document.scene) ||
    !valid;
  const blocked = busy || !valid || !name.trim();
  const already =
    !dirty && document && published?.id === document.id && published.revision === document.revision;

  function change(scene: CanvasScene, meta?: { coalesce?: string }) {
    if (busy) return;
    const now = Date.now(),
      key = meta?.coalesce;
    const merge = key && last.current.key === key && now - last.current.at < 1200;
    last.current = { key, at: now };
    setHistory((h) =>
      merge && h.past.length
        ? { ...h, present: structuredClone(scene), future: [] }
        : changeCanvas(h, scene),
    );
  }
  function travel(redo = false) {
    if (busy) return;
    last.current = { at: 0 };
    setHistory(redo ? redoCanvas : undoCanvas);
  }
  async function save(publish = false, copy = false, exit = false) {
    if (blocked) return;
    setBusy(true);
    try {
      let saved = document;
      if (copy || dirty || !saved) {
        saved = await api.save(
          copy ? { ...current, name: Array.from(name).slice(0, 115).join('') + ' 副本' } : current,
          copy ? undefined : document,
        );
        setName(saved.name);
        setDocument(saved);
        onSaved(saved);
      }
      if (publish) await onPublish(saved);
      else report((standalone ? '已保存到本机画布库「' : '已保存「') + saved.name + '」');
      if (exit) onBack();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.code === 'revision_conflict'))
        setConfirm('conflict');
      else report(message(err), true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty || busy) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (!e.metaKey && !e.ctrlKey) || preview || confirm) return;
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!busy) void save();
        return;
      }
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('input,textarea,select,[contenteditable=true]')
      )
        return;
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        travel(key === 'y' || e.shiftKey);
      }
    };
    window.addEventListener('beforeunload', leave);
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('beforeunload', leave);
      window.removeEventListener('keydown', keys);
    };
  });

  return (
    <div className="workbench">
      <div className="editor-shell" hidden={preview}>
        <div className="editor-bar">
          <button
            disabled={busy}
            className="icon-btn"
            title="返回画布库"
            aria-label="返回画布库"
            onClick={() => (dirty ? setConfirm('leave') : onBack())}
          >
            <ArrowLeft />
          </button>
          <img src="/icon.svg" width={29} alt="" />
          <input
            className="title-field"
            aria-label="画布名称"
            placeholder="画布名称"
            maxLength={120}
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
          <small className="save-state">
            {busy
              ? '保存中…'
              : !valid
                ? '检查输入'
                : dirty
                  ? '未保存'
                  : already
                    ? standalone
                      ? '本机播放中'
                      : '已发布'
                    : '已保存'}
          </small>
          <div className="row editor-actions">
            {standalone && (
              <button
                className="icon-btn"
                aria-label="网页游戏"
                title="网页游戏"
                disabled={busy}
                onClick={() => setConfirm('games')}
              >
                <Gamepad2 />
              </button>
            )}
            <button
              className="icon-btn"
              aria-label="撤销"
              title="撤销 (Ctrl / ⌘ Z)"
              disabled={busy || !history.past.length}
              onClick={() => travel()}
            >
              <Undo2 />
            </button>
            <button
              className="icon-btn"
              aria-label="重做"
              title="重做 (Ctrl / ⌘ Shift Z)"
              disabled={busy || !history.future.length}
              onClick={() => travel(true)}
            >
              <Redo2 />
            </button>
            <div className="bar-rule" />
            <button
              className="icon-btn"
              aria-label="导出 JSON"
              title="导出 JSON"
              disabled={!valid || busy}
              onClick={() => void downloadScene(current).catch((err) => report(message(err), true))}
            >
              <Download />
            </button>
            <button
              className="icon-btn"
              aria-label="独立预览"
              title="独立预览"
              disabled={!valid}
              onClick={() => setPreview(true)}
            >
              <Expand />
            </button>
            <button
              className="action"
              disabled={blocked || !dirty}
              onClick={() => void save()}
              title="保存 (Ctrl / ⌘ S)"
              aria-label="保存"
            >
              <Save />
              <span>保存</span>
            </button>
            {!host?.remote && (
              <button
                className="action primary"
                disabled={blocked || (!standalone && !!already)}
                onClick={() => setConfirm('publish')}
              >
                <Radio />
                {standalone ? '在本机播放' : already ? '已发布' : '发布到播放端'}
              </button>
            )}
          </div>
        </div>
        <RichSceneEditor
          scene={history.present}
          onChange={change}
          onValidityChange={setValid}
          disabled={busy}
        />
      </div>
      {preview && <Stage item={current} preview exit={closePreview} />}
      {standalone && confirm === 'games' && (
        <GameManager
          initialSlot={
            (
              history.present.elements.find((e) => e.type === 'web_game')?.data as
                { slot?: string } | undefined
            )?.slot
          }
          close={() => setConfirm(null)}
        />
      )}
      {confirm === 'leave' && (
        <Modal title="保存修改？" close={() => setConfirm(null)}>
          <p>「{name || '未命名画布'}」有未保存的修改。离开后将丢失这些修改。</p>
          <div className="row end">
            <button className="text-button trash" onClick={onBack}>
              放弃修改
            </button>
            <button className="action" onClick={() => setConfirm(null)}>
              继续编辑
            </button>
            <button
              className="action primary"
              disabled={blocked}
              onClick={() => {
                setConfirm(null);
                void save(false, false, true);
              }}
            >
              保存并返回
            </button>
          </div>
        </Modal>
      )}
      {confirm === 'publish' && (
        <Modal title={standalone ? '在本机播放' : '发布到播放端'} close={() => setConfirm(null)}>
          <p>
            将{dirty ? '保存并' : ''}
            {standalone ? '在本机播放' : '发布'}「{name}」。
            {standalone && already
              ? ''
              : published
                ? '这会替换当前播放的「' + published.name + '」。'
                : standalone
                  ? ''
                  : '所有已连接的播放端将同步显示。'}
          </p>
          <div className="row end">
            <button className="action" onClick={() => setConfirm(null)}>
              取消
            </button>
            <button
              className="action primary"
              onClick={() => {
                setConfirm(null);
                void save(true);
              }}
            >
              {standalone ? '确认播放' : '确认发布'}
            </button>
          </div>
        </Modal>
      )}
      {confirm === 'conflict' && (
        <Modal title="画布版本已变化" close={() => setConfirm(null)}>
          <p>其他窗口已更新或删除这份画布。可以将当前修改保存为副本，原有版本不会被覆盖。</p>
          <div className="row end">
            <button className="action" onClick={() => setConfirm(null)}>
              继续编辑
            </button>
            <button
              className="action primary"
              onClick={() => {
                setConfirm(null);
                void save(false, true);
              }}
            >
              <CopyPlus />
              保存副本
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
