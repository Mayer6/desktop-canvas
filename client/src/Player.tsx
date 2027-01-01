import { standalone } from './edition';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Expand, LogOut, Minimize, MonitorPlay, Radio, X } from 'lucide-react';
import { api, ApiError, host, message, setToken, token, type CanvasDoc, type Content } from './api';
import { SceneRenderer } from './canvas/SceneRenderer';
import { Login, Loading } from './ui';

export function Stage({
  item,
  preview = false,
  exit,
  issue,
}: {
  item: Content | null;
  preview?: boolean;
  exit: () => void;
  issue?: string;
}) {
  const [show, setShow] = useState(true);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [note, setNote] = useState('');
  const wallpaper = !preview && host?.mode === 'wallpaper';
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reveal = () => {
      setShow(true);
      clearTimeout(timer);
      timer = setTimeout(() => setShow(false), 2600);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement && preview) exit();
      else reveal();
    };
    const change = () => setFullscreen(!!document.fullscreenElement);
    reveal();
    document.addEventListener('fullscreenchange', change);
    window.addEventListener('pointermove', reveal);
    window.addEventListener('pointerdown', reveal);
    window.addEventListener('keydown', key);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', reveal);
      window.removeEventListener('pointerdown', reveal);
      window.removeEventListener('keydown', key);
      document.removeEventListener('fullscreenchange', change);
    };
  }, [preview, exit]);
  async function toggle() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setNote('当前窗口不支持全屏');
    }
  }
  const sample =
    !host?.webview &&
    item?.scene.elements.some((el) => el.type === 'desktop_icons' || el.type === 'system_monitor');
  return (
    <main className={'stage' + (show || !item ? ' controls-visible' : '')}>
      {item ? (
        <SceneRenderer scene={item.scene} interactive />
      ) : (
        <div className="center-state">
          <MonitorPlay size={46} strokeWidth={1.3} />
          <h1>{standalone ? '等待选择画布' : '等待发布画布'}</h1>
          <p>
            {standalone
              ? '在画布库选择作品，点击「在本机播放」。'
              : '在画布库选择作品，点击「发布到播放端」，这里会自动更新。'}
          </p>
          {!wallpaper && !host?.remote && (
            <button className="action" onClick={exit}>
              <ArrowLeft />
              返回画布库
            </button>
          )}
        </div>
      )}
      {!wallpaper && (
        <div className="stage-actions">
          <button
            className="icon-btn"
            onClick={async () => {
              if (preview && document.fullscreenElement)
                await document.exitFullscreen().catch(() => {});
              exit();
            }}
            title={preview ? '退出预览' : '打开画布库'}
            aria-label={preview ? '退出预览' : '打开画布库'}
          >
            {preview ? <X /> : <ArrowLeft />}
          </button>
          <span className="stage-label">{item?.name ?? (standalone ? '本机播放' : '播放端')}</span>
          {item && !preview && <Radio size={16} />}
          <button
            className="icon-btn"
            onClick={toggle}
            title={fullscreen ? '退出全屏' : '全屏'}
            aria-label={fullscreen ? '退出全屏' : '全屏'}
          >
            {fullscreen ? <Minimize /> : <Expand />}
          </button>
          {!standalone && !preview && token('viewer') && (
            <button
              className="icon-btn"
              onClick={() => {
                setToken('viewer', '');
                location.reload();
              }}
              title="退出连接"
              aria-label="退出连接"
            >
              <LogOut />
            </button>
          )}
        </div>
      )}
      {sample && <span className="sample-chip">示例数据</span>}
      {(issue || note) && (
        <div className="stage-issue" role="status">
          {issue || note}
        </div>
      )}
    </main>
  );
}

export function Player() {
  const [item, setItem] = useState<CanvasDoc | null | undefined>();
  const [login, setLogin] = useState(false);
  const [issue, setIssue] = useState('');
  const exit = useCallback(() => {
    if (host) void host.openEditor().catch((e) => setIssue(message(e)));
    else location.hash = '#/';
  }, []);
  useEffect(() => {
    if (login) return;
    let stopped = false,
      tag: string | undefined,
      timer: ReturnType<typeof setTimeout>;
    const abort = new AbortController();
    const poll = async () => {
      const timeout = AbortSignal.timeout(12000);
      try {
        const res = await api.display(tag, AbortSignal.any([abort.signal, timeout]));
        if (stopped) return;
        if (res) {
          const next = res.body.canvas;
          setItem((old) =>
            old && next && old.id === next.id && old.revision === next.revision ? old : next,
          );
          tag = res.etag;
        }
        setIssue('');
      } catch (err) {
        if (stopped) return;
        if (!standalone && !host && err instanceof ApiError && [401, 403].includes(err.status)) {
          setItem(undefined);
          setLogin(true);
          return;
        }
        setIssue(standalone ? message(err) : '暂时无法同步，正在重试…');
      }
      if (!stopped) timer = setTimeout(poll, 2500);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      abort.abort();
    };
  }, [login]);
  if (login)
    return (
      <Login
        role="viewer"
        onAccess={async (key) => {
          await api.display(undefined, undefined, key);
          setToken('viewer', key);
          setLogin(false);
        }}
      />
    );
  if (item === undefined && !issue)
    return <Loading>{standalone ? '正在读取本机画布…' : '连接播放端…'}</Loading>;
  return <Stage key={item?.id} item={item ?? null} issue={issue} exit={exit} />;
}
