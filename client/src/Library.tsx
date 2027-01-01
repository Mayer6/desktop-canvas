import { previewUrl, standalone } from './edition';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Copy,
  Download,
  Expand,
  FilePlus2,
  FolderOpen,
  Gamepad2,
  Import,
  Layers3,
  LogOut,
  Monitor,
  MonitorPlay,
  PencilLine,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Wallpaper,
  X,
} from 'lucide-react';
import { SceneRenderer } from './canvas/SceneRenderer';
import {
  downloadScene,
  host,
  importScene,
  isDoc,
  message,
  setToken,
  token,
  type CanvasDoc,
  type Content,
  type Preset,
  type Source,
} from './api';
import { GameManager } from './GameManager';
import { Logo, Modal } from './ui';

type Props = {
  presets: Preset[];
  canvases: CanvasDoc[];
  canvas: CanvasDoc | null;
  active: string;
  select: (id: string) => void;
  edit: (draft: Content, original?: CanvasDoc) => void;
  preview: (item: Content) => void;
  publish: (item: Source) => void;
  remove: (item: CanvasDoc) => void;
  stop: () => void;
  reload: () => void;
  busy: boolean;
  error: (text: string) => void;
};

const formatTime = (doc: CanvasDoc) =>
  new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(doc.updatedAt));
const newCanvas = (): Content => ({
  name: '未命名画布',
  scene: {
    version: 1,
    pages: [{ id: 'desktop', name: '桌面', width: 1920, height: 1080, background: '#101b30' }],
    active_page_id: 'desktop',
    elements: [],
  },
});
const sameVersion = (item: Source, current: CanvasDoc | null) =>
  isDoc(item) && item.id === current?.id && item.revision === current.revision;

function Thumbnail({ item }: { item: Source }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  return (
    <div className="thumb" ref={ref} aria-hidden="true">
      {!isDoc(item) && !fallback ? (
        <img src={previewUrl(item.id)} alt="" onError={() => setFallback(true)} />
      ) : (
        visible && (
          <div className="mini-render" inert>
            <SceneRenderer scene={item.scene} />
          </div>
        )
      )}
    </div>
  );
}
export function Library({
  presets,
  canvases,
  canvas,
  active,
  select,
  edit,
  preview,
  publish,
  remove,
  stop,
  reload,
  busy,
  error,
}: Props) {
  const [mine, setMine] = useState(() => canvases.some((c) => c.id === active));
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<'games' | 'help' | 'player' | 'delete' | 'stop' | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const hero = useRef<HTMLElement>(null);
  const visible: Source[] = (mine ? canvases : presets).filter((item) =>
    [item.name, ...(isDoc(item) ? [] : [item.kind, item.note])]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const item = visible.find((c) => c.id === active) ?? visible[0];
  const page = item?.scene.pages?.find((p) => p.id === item.scene.active_page_id);
  const index = visible.findIndex((c) => c === item);
  const link = new URL('#/display', location.href).href;
  function pick(id: string) {
    select(id);
    if (hero.current && hero.current.getBoundingClientRect().top < -90)
      hero.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function switchTab(next: boolean) {
    setQuery('');
    setMine(next);
    if (next !== mine) select((next ? canvases : presets)[0]?.id ?? '');
  }
  function next(by: number) {
    if (item) pick(visible[(index + by + visible.length) % visible.length].id);
  }
  function openPlayer(wallpaper = false) {
    if (host) {
      void host
        .openDisplay(wallpaper ? 'wallpaper' : 'window')
        .then(() => setDialog(null))
        .catch((e) => error(message(e)));
    } else {
      window.open(link, '_blank', 'noopener,noreferrer');
    }
  }
  const create = () => edit(newCanvas());
  const compact = !standalone && host?.remote;
  const previewData = item?.scene.elements.some(
    (e) => e.type === 'desktop_icons' || e.type === 'system_monitor',
  );
  return (
    <div className="library">
      <header className="shell-bar">
        <div className="wrap shell-inner">
          <Logo />
          <div className="shell-actions">
            {standalone && (
              <button
                className="link-button game-open"
                aria-label="网页游戏"
                title="网页游戏"
                onClick={() => setDialog('games')}
              >
                <Gamepad2 />
                <span>网页游戏</span>
              </button>
            )}
            <button
              aria-label={standalone ? '本机播放管理' : '播放端管理'}
              className="link-button connection"
              onClick={() => setDialog('player')}
              title={standalone ? '本机播放管理' : '播放端管理'}
            >
              <span className={canvas || compact ? 'led on' : 'led'}></span>
              <span>
                {compact ? '远程播放' : canvas ? '正在播放' : standalone ? '本机播放' : '播放端'}
              </span>
              <Monitor size={17} />
            </button>
            <button
              className="icon-btn help"
              aria-label="使用帮助"
              onClick={() => setDialog('help')}
            >
              <CircleHelp />
            </button>
            <div className="bar-rule" />
            <input
              hidden
              type="file"
              accept=".json,application/json"
              aria-label="选择画布文件"
              ref={file}
              onChange={async (e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (!f) return;
                try {
                  edit(await importScene(f));
                } catch (err) {
                  error(message(err));
                }
              }}
            />
            <button
              className="action import"
              aria-label="导入画布"
              onClick={() => file.current?.click()}
            >
              <Import />
              <span>导入</span>
            </button>
            <button className="action primary" aria-label="新建画布" onClick={create}>
              <Plus />
              <span>新建画布</span>
            </button>
          </div>
        </div>
      </header>
      <main className="wrap catalog">
        {item && (
          <section className="hero" ref={hero} aria-label="画布详情">
            <div className="live-view">
              <div
                className="hero-art"
                inert
                key={item.id + ':' + (isDoc(item) ? item.revision : 'preset')}
              >
                <SceneRenderer scene={item.scene} />
              </div>
              <button
                className="select-overlay"
                onClick={() => preview(item)}
                aria-label={'预览 ' + item.name}
              >
                <span className="hover-label">
                  <Expand />
                  互动预览
                </span>
              </button>
            </div>
            <div className="hero-detail">
              <div className="eyebrow">
                <span className="tag">
                  <Layers3 size={15} />
                  {isDoc(item) ? '我的画布' : item.kind}
                </span>
                <div className="arrows">
                  <button
                    className="icon-btn"
                    disabled={visible.length < 2}
                    aria-label="上一个画布"
                    onClick={() => next(-1)}
                  >
                    <ChevronLeft />
                  </button>
                  <span>
                    {String(index + 1).padStart(2, '0')} <i>/</i>{' '}
                    {String(visible.length).padStart(2, '0')}
                  </span>
                  <button
                    className="icon-btn"
                    disabled={visible.length < 2}
                    aria-label="下一个画布"
                    onClick={() => next(1)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
              <div className="hero-info">
                <h1 title={item.name}>{item.name}</h1>
                <p>
                  {isDoc(item)
                    ? '第 ' + item.revision + ' 版 · ' + formatTime(item) + ' 更新'
                    : item.note}
                </p>
                <div className="spec">
                  {page?.width ?? 1920} × {page?.height ?? 1080}
                  <i />
                  {item.scene.elements.length} 个元素
                  <i />
                  {previewData ? '示例数据' : (item.scene.pages?.length || 1) + ' 页'}
                </div>
              </div>
              <div className="hero-buttons">
                <button
                  className="action primary"
                  disabled={busy}
                  onClick={() => edit(item, isDoc(item) ? item : undefined)}
                >
                  <PencilLine />
                  {isDoc(item) ? '编辑画布' : '用此预设新建'}
                </button>
                <button className="action" onClick={() => preview(item)}>
                  <Expand />
                  互动预览
                </button>
              </div>
              <div className="minor">
                {!compact && (
                  <button
                    className="text-button"
                    title={
                      standalone
                        ? '保存当前版本并在本机播放'
                        : isDoc(item)
                          ? '将本版本发送到播放端'
                          : '自动保存为我的画布并发布'
                    }
                    onClick={() =>
                      sameVersion(item, canvas) ? setDialog('player') : publish(item)
                    }
                    disabled={busy}
                  >
                    {sameVersion(item, canvas) ? <Check /> : <Radio />}
                    {standalone
                      ? sameVersion(item, canvas)
                        ? '播放管理'
                        : '在本机播放'
                      : sameVersion(item, canvas)
                        ? '已发布'
                        : '发布到播放端'}
                  </button>
                )}
                <button
                  className="text-button"
                  onClick={() => void downloadScene(item).catch((e) => error(message(e)))}
                >
                  <Download />
                  导出 JSON
                </button>
                {isDoc(item) && (
                  <button
                    className="text-button trash"
                    onClick={() => setDialog('delete')}
                    disabled={busy}
                    aria-label="删除画布"
                    title="删除画布"
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            </div>
          </section>
        )}
        <div className="list-bar">
          <div className="tabs" aria-label="作品分类">
            <button aria-pressed={!mine} onClick={() => switchTab(false)}>
              预设画布 <small>{presets.length}</small>
            </button>
            <button aria-pressed={mine} onClick={() => switchTab(true)}>
              我的画布 <small>{canvases.length}</small>
            </button>
          </div>
          <div className="search-tools">
            <button
              className="icon-btn"
              title="刷新画布库"
              aria-label="刷新画布库"
              onClick={reload}
              disabled={busy}
            >
              <RefreshCw className={busy ? 'spin' : ''} />
            </button>
            <label className="field search">
              <Search />
              <input
                aria-label="搜索画布"
                placeholder="搜索画布"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button className="icon-btn" aria-label="清空搜索" onClick={() => setQuery('')}>
                  <X />
                </button>
              )}
            </label>
          </div>
        </div>
        {standalone && (
          <p className="local-storage-note">
            {host
              ? '画布保存在本机应用中。'
              : '画布保存在当前浏览器中，清理浏览器数据可能丢失作品。'}
            请用「导出 JSON」备份重要画布。
          </p>
        )}
        {visible.length ? (
          <div className="tiles">
            {visible.map((t) => (
              <div key={t.id} className="tile" data-selected={item === t}>
                <Thumbnail item={t} />
                <div className="tile-meta">
                  <strong>{t.name}</strong>
                  {sameVersion(t, canvas) ? (
                    <span className="live-label">
                      <Radio size={13} />
                      播放中
                    </span>
                  ) : (
                    <span>{isDoc(t) ? 'v' + t.revision : t.kind}</span>
                  )}
                </div>
                {item === t && (
                  <span className="selected-mark">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
                <button
                  className="select-overlay"
                  aria-label={t.name}
                  aria-pressed={item === t}
                  onClick={() => pick(t.id)}
                  onDoubleClick={() => preview(t)}
                />
              </div>
            ))}
          </div>
        ) : (
          <section className="library-empty">
            {query ? (
              <>
                <Search />
                <h2>没有匹配的画布</h2>
                <button className="action" onClick={() => setQuery('')}>
                  清空搜索
                </button>
              </>
            ) : (
              <>
                <FolderOpen />
                <h2>还没有保存的画布</h2>
                <p>选择一个预设开始编辑，或创建空白画布。</p>
                <div className="row">
                  <button className="action" onClick={() => switchTab(false)}>
                    浏览预设
                  </button>
                  <button className="action primary" aria-label="新建画布" onClick={create}>
                    <FilePlus2 />
                    新建画布
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      </main>
      {standalone && dialog === 'games' && (
        <GameManager close={() => setDialog(null)} create={edit} />
      )}
      {dialog === 'delete' && item && isDoc(item) && (
        <Modal title="删除画布" close={() => setDialog(null)}>
          <p>
            确定删除「{item.name}」？删除后无法恢复。
            {item.id === canvas?.id &&
              (standalone
                ? '已选的版本会继续播放，可在本机播放管理中停止。'
                : '已发布的快照会继续播放，可在播放端管理里停止。')}
          </p>
          <div className="row end">
            <button className="action" onClick={() => setDialog(null)}>
              取消
            </button>
            <button
              className="action danger"
              onClick={() => {
                setDialog(null);
                remove(item);
              }}
            >
              确认删除
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'help' && (
        <Modal title="使用桌面画布" close={() => setDialog(null)}>
          <section className="instructions">
            <h3>从预设开始</h3>
            <p>点选画布后可以互动预览。用预设新建会生成可编辑的副本，原预设保持不变。</p>
            <h3>{standalone ? '保存与播放' : '保存与发布'}</h3>
            <p>
              {standalone
                ? '「保存」更新本机画布库。选择「在本机播放」将保存并展示当前版本。后续修改需要再次播放才会生效。'
                : '「保存」只更新画布库。点击「发布到播放端」才会替换正在展示的画布。直接发布预设会先保存副本。'}
            </p>
            <h3>本机数据</h3>
            <p>
              浏览器使用示例桌面图标和仪表数据。使用桌面客户端播放可读取本机支持的指标，桌面数据不会上传。
            </p>
            <h3>备份与迁移</h3>
            <p>「导出 JSON」保存当前场景。导入后可以继续编辑，保存时创建新的画布。</p>
          </section>
          {!standalone && token('admin') && (
            <button
              className="action"
              onClick={() => {
                setToken('admin', '');
                location.reload();
              }}
            >
              <LogOut />
              退出管理连接
            </button>
          )}
        </Modal>
      )}
      {dialog === 'stop' && (
        <Modal title="停止播放" close={() => setDialog('player')}>
          <p>
            {standalone ? '本机播放窗口将回到等待状态。' : '所有连接此服务的播放端会回到等待状态。'}
            画布库中的作品会保留。
          </p>
          <div className="row end">
            <button className="action" onClick={() => setDialog('player')}>
              取消
            </button>
            <button
              className="action danger"
              onClick={() => {
                setDialog(null);
                stop();
              }}
            >
              确认停止
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'player' && (
        <Modal title={standalone ? '本机播放管理' : '播放端管理'} close={() => setDialog(null)}>
          <div className="playing">
            <MonitorPlay />
            <div>
              <strong>
                {compact
                  ? '连接远程播放服务'
                  : (canvas?.name ?? (standalone ? '尚未选择画布' : '尚未发布画布'))}
              </strong>
              <p>
                {compact
                  ? '当前客户端只读接收远程画布。本地编辑的内容只保存到本机。'
                  : canvas
                    ? (standalone ? '本机播放版本 v' : '当前发布版本 v') + canvas.revision
                    : standalone
                      ? '在画布详情中选择「在本机播放」。'
                      : '在画布详情选择「发布到播放端」，播放窗口将自动同步。'}
              </p>
            </div>
          </div>
          {!standalone && !host && (
            <>
              <div className="field copy-link">
                <input
                  readOnly
                  aria-label="播放链接"
                  value={link}
                  onClick={(e) => e.currentTarget.select()}
                />
                <button
                  className="icon-btn"
                  title="复制链接"
                  aria-label="复制链接"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    } catch {
                      error('请选中播放链接手动复制。');
                    }
                  }}
                >
                  {copied ? <Check /> : <Copy />}
                </button>
              </div>
              <p className="small">
                {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
                  ? '本机地址仅在这台设备有效。'
                  : '把链接交给播放设备。启用认证时，需要单独输入播放令牌。'}
              </p>
            </>
          )}
          {host && (
            <button
              className="text-button"
              onClick={() =>
                void host
                  ?.closeDisplay()
                  .then(() => setDialog(null))
                  .catch((e) => error(message(e)))
              }
            >
              关闭本机展示窗口
            </button>
          )}
          <div className="row end">
            {canvas && !compact && (
              <button className="text-button trash" onClick={() => setDialog('stop')}>
                <Square />
                停止播放
              </button>
            )}
            {host && (
              <button className="action" onClick={() => openPlayer(true)}>
                <Wallpaper />
                桌面模式
              </button>
            )}
            <button className="action primary" onClick={() => openPlayer()}>
              <ArrowUpRight />
              打开播放窗口
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
