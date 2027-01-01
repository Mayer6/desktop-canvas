import { useEffect, useRef, useState } from 'react';
import { Gamepad2, Play, X, Maximize, RotateCw } from 'lucide-react';
import { getGame, gameHost } from './games';
import './game-frame.css';

export function GameFrame({ slot }: { slot: string }) {
  const [binding, setBinding] = useState(() => getGame(slot));
  const [running, setRunning] = useState(false);
  const [generation, restart] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [issue, setIssue] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const update = () => {
      setBinding(getGame(slot));
      setRunning(false);
      setIssue('');
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'desktop-canvas.game.' + slot) update();
    };
    update();
    window.addEventListener('storage', onStorage);
    window.addEventListener('canvas-game-change', update);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('canvas-game-change', update);
    };
  }, [slot]);
  useEffect(() => {
    if (!running || loaded) return;
    const t = setTimeout(() => setIssue('加载时间较长，请检查游戏来源。'), 15000);
    return () => clearTimeout(t);
  }, [running, loaded, generation]);
  const passive = gameHost?.mode === 'wallpaper';
  const url =
    binding?.kind === 'local' ? 'canvas-game://' + binding.id + '/index.html' : binding?.url;
  const start = () => {
    setIssue('');
    setLoaded(false);
    restart((n) => n + 1);
    setRunning(true);
  };
  const close = () => {
    setRunning(false);
    setIssue('');
    if (wrap.current && document.fullscreenElement === wrap.current)
      void document.exitFullscreen().catch(() => {});
  };
  return (
    <div ref={wrap} className="game-surface">
      {running && url ? (
        <>
          <iframe
            key={generation}
            ref={frame}
            title={'网页游戏 ' + slot}
            src={url}
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin allow-pointer-lock"
            allow="fullscreen; autoplay"
            onLoad={() => {
              setLoaded(true);
              setIssue('');
              frame.current?.focus();
            }}
          />
          <div className="game-float">
            <button title="重载游戏" aria-label="重载游戏" onClick={start}>
              <RotateCw />
            </button>
            <button
              title="切换游戏全屏"
              aria-label="切换游戏全屏"
              onClick={() => {
                const task = document.fullscreenElement
                  ? document.exitFullscreen()
                  : wrap.current?.requestFullscreen();
                void task
                  ?.then(() => frame.current?.focus())
                  .catch(() => setIssue('请使用播放窗口的全屏按钮。'));
              }}
            >
              <Maximize />
            </button>
            <button title="退出游戏" aria-label="退出游戏" onClick={close}>
              <X />
            </button>
          </div>
        </>
      ) : (
        <div className="game-start">
          <Gamepad2 size={60} />
          <strong>{binding?.name || '网页游戏 · 插槽 ' + slot}</strong>
          {passive ? (
            <span>请在交互播放窗口中启动游戏</span>
          ) : binding ? (
            <>
              <span>
                {binding.kind === 'url'
                  ? '将连接 ' + new URL(binding.url).origin + '，游戏可能自行联网'
                  : '本地游戏 · 插槽 ' + slot}
              </span>
              <button onClick={start}>
                <Play />
                启动游戏
              </button>
            </>
          ) : (
            <span>请在画布库的「网页游戏」中配置插槽 {slot}</span>
          )}
        </div>
      )}
      {issue && (
        <div role="status" className="game-message">
          {issue}
        </div>
      )}
    </div>
  );
}
