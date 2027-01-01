import { standalone } from './edition';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';
import {
  api,
  ApiError,
  host,
  isDoc,
  message,
  setToken,
  type CanvasDoc,
  type Content,
  type Source,
} from './api';
import { Library } from './Library';
import { Player, Stage } from './Player';
import { ErrorScreen, Loading, Login, Modal } from './ui';

const Editor = lazy(() => import('./Editor'));
type Data = Awaited<ReturnType<typeof api.library>>;
type Editing = { initial: Content; original?: CanvasDoc };
function Workspace() {
  const [data, setData] = useState<Data>();
  const [access, setAccess] = useState<'login' | 'error' | 'ready' | 'loading'>('loading');
  const [error, setError] = useState('');
  const [edit, setEdit] = useState<Editing>();
  const [preview, setPreview] = useState<Content>();
  const [active, setActive] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Source>();
  const [toast, setToast] = useState<{ text: string; error: boolean }>();
  const lastLoad = useRef(0);
  const closePreview = useCallback(() => setPreview(undefined), []);
  const report = useCallback((text: string, error = false) => setToast({ text, error }), []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(undefined), toast.error ? 6500 : 3500);
    return () => clearTimeout(id);
  }, [toast]);
  const load = useCallback(async (key?: string) => {
    const version = ++lastLoad.current;
    setBusy(true);
    try {
      const result = await api.library(key);
      if (version !== lastLoad.current) return;
      if (key) setToken('admin', key);
      setData(result);
      setAccess('ready');
    } catch (e) {
      if (version !== lastLoad.current) return;
      if (key) throw e;
      if (!standalone && !host && e instanceof ApiError && [401, 403].includes(e.status)) {
        setAccess('login');
      } else {
        setError(message(e));
        setAccess('error');
      }
    } finally {
      if (version === lastLoad.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    function refresh() {
      if (!edit && !pending && !preview && access === 'ready' && !busy) void load();
    }
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [access, busy, edit, pending, preview, load]);
  if (access === 'login') return <Login role="admin" onAccess={load} />;
  if (access === 'error') return <ErrorScreen text={error} retry={() => void load()} />;
  if (!data) return <Loading>正在加载画布库…</Loading>;
  function saved(doc: CanvasDoc) {
    setData((d) => d && { ...d, canvases: [doc, ...d.canvases.filter((c) => c.id !== doc.id)] });
    setActive(doc.id);
  }
  async function publishDoc(doc: CanvasDoc) {
    const { canvas } = await api.publish(doc);
    setData((d) => d && { ...d, canvas });
    if (standalone) {
      if (host) await host.openDisplay('window');
      else location.hash = '#/display';
    } else report('已发布「' + doc.name + '」，播放端将自动同步。');
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      report(message(e), true);
      if (e instanceof ApiError && [404, 409].includes(e.status)) void load();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {edit ? (
        <Suspense fallback={<Loading>正在打开编辑器…</Loading>}>
          <Editor
            {...edit}
            published={data.canvas}
            onSaved={saved}
            report={report}
            onPublish={publishDoc}
            onBack={() => {
              setEdit(undefined);
              void load();
            }}
          />
        </Suspense>
      ) : (
        <div hidden={!!preview}>
          <Library
            {...data}
            active={active}
            select={setActive}
            busy={busy}
            error={(text) => report(text, true)}
            reload={() => void load()}
            edit={(initial, original) => {
              setToast(undefined);
              setEdit({ initial, original });
            }}
            preview={setPreview}
            publish={setPending}
            remove={(item) =>
              void run(async () => {
                await api.remove(item);
                setData((d) => d && { ...d, canvases: d.canvases.filter((c) => c.id !== item.id) });
                report('已删除「' + item.name + '」');
              })
            }
            stop={() =>
              void run(async () => {
                await api.stop();
                setData((d) => d && { ...d, canvas: null });
                report('已停止播放');
              })
            }
          />
        </div>
      )}
      {pending && (
        <Modal
          title={standalone ? '在本机播放' : '发布到播放端'}
          close={() => setPending(undefined)}
        >
          <p>
            {standalone
              ? isDoc(pending)
                ? '在本机播放「' + pending.name + '」的第 ' + pending.revision + ' 版。'
                : '将「' + pending.name + '」保存到本机画布库并播放。'
              : isDoc(pending)
                ? '发布「' + pending.name + '」的第 ' + pending.revision + ' 版。'
                : '将「' + pending.name + '」保存到「我的画布」并发布。'}
            {data.canvas
              ? '当前播放的「' + data.canvas.name + '」将被替换。'
              : standalone
                ? ''
                : '所有已连接的播放端会自动同步。'}
          </p>
          <div className="row end">
            <button className="action" onClick={() => setPending(undefined)}>
              取消
            </button>
            <button
              className="action primary"
              disabled={busy}
              onClick={() => {
                setPending(undefined);
                void run(async () => {
                  let doc: CanvasDoc;
                  if (isDoc(pending)) doc = pending;
                  else {
                    doc =
                      data.canvases.find(
                        (c) =>
                          c.name === pending.name &&
                          JSON.stringify(c.scene) === JSON.stringify(pending.scene),
                      ) ?? (await api.save(pending));
                    setData(
                      (d) =>
                        d && {
                          ...d,
                          canvases: [doc, ...d.canvases.filter((c) => c.id !== doc.id)],
                        },
                    );
                  }
                  await publishDoc(doc);
                });
              }}
            >
              {standalone ? '确认播放' : '确认发布'}
            </button>
          </div>
        </Modal>
      )}
      {preview && <Stage item={preview} preview exit={closePreview} />}
      {toast && (
        <div
          className={'notice' + (toast.error ? ' alert' : '')}
          role={toast.error ? 'alert' : 'status'}
        >
          {toast.error ? <AlertCircle /> : <Check />}
          <span>{toast.text}</span>
          <button className="icon-btn" onClick={() => setToast(undefined)} aria-label="关闭提示">
            <X />
          </button>
        </div>
      )}
    </>
  );
}

function showPlayer() {
  if (host) return host.mode !== 'editor';
  return location.hash === '#/display';
}
export default function App() {
  const [player, setPlayer] = useState(showPlayer);
  useEffect(() => {
    const update = () => setPlayer(showPlayer());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => {
    document.title = standalone
      ? player
        ? '本机播放 · 桌面画布'
        : '桌面画布 · 单机版'
      : player
        ? '播放端 · 桌面画布'
        : '桌面画布 · Desktop Canvas';
  }, [player]);
  return player ? <Player /> : <Workspace />;
}
