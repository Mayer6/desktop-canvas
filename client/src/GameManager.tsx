import { useEffect, useState } from 'react';
import { Check, FolderOpen, Gamepad2, Globe, Plus } from 'lucide-react';
import { type Content, message } from './api';
import { type GameBinding, gameHost, getGame, setGame } from './games';
import { Modal } from './ui';

const slots = Array.from({ length: 8 }, (_, i) => String(i + 1));
type LocalGame = { id: string; name: string };
function urlGame(value: string): GameBinding {
  const invalid = () =>
    new Error('请填写 HTTPS 网址，或使用本机的 http://localhost 或 http://127.0.0.1 地址。');
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw invalid();
  }
  if (
    url.username ||
    url.password ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    )
  )
    throw invalid();
  return { kind: 'url', url: url.href, name: url.hostname };
}

function gameCanvas(slot: string): Content {
  return {
    name: '网页游戏 · 插槽 ' + slot,
    scene: {
      version: 1,
      active_page_id: 'desktop',
      pages: [{ id: 'desktop', name: '桌面', width: 1920, height: 1080, background: '#101115' }],
      elements: [
        {
          id: 'game',
          type: 'web_game',
          page_id: 'desktop',
          x: 0,
          y: 0,
          width: 100,
          height: 100,
          style: {},
          data: { slot },
        },
      ],
    },
  };
}

export function GameManager({
  close,
  create,
  initialSlot = '1',
}: {
  close: () => void;
  create?: (draft: Content) => void;
  initialSlot?: string;
}) {
  const [slot, setSlot] = useState(slots.includes(initialSlot) ? initialSlot : '1');
  const [draft, setDraft] = useState(() => getGame(slot));
  const [folders, setFolders] = useState<LocalGame[]>([]);
  const [busy, setBusy] = useState(Boolean(gameHost));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revoking, setRevoking] = useState<string>();
  const input = draft?.kind === 'url' ? draft.url : '';
  const selected = draft?.kind === 'local' ? draft.id : undefined;
  const current = getGame(slot);

  useEffect(() => {
    if (!gameHost) return;
    let active = true;
    gameHost
      .listGames()
      .then((entries) => {
        if (active) setFolders(entries);
      })
      .catch((err) => {
        if (active) setError(message(err));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function select(binding: GameBinding | undefined) {
    setDraft(binding);
    setError('');
    setNotice('');
    setRevoking(undefined);
  }
  async function choose() {
    if (!gameHost || busy) return;
    setBusy(true);
    try {
      const entry = await gameHost.pickGame();
      if (entry) {
        setFolders((items) => [entry, ...items.filter((x) => x.id !== entry.id)]);
        select({ kind: 'local', id: entry.id, name: entry.name });
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  async function forget(id: string) {
    if (!gameHost || busy) return;
    setBusy(true);
    try {
      await gameHost.forgetGame(id);
      setFolders((items) => items.filter((x) => x.id !== id));
      if (selected === id) setDraft(undefined);
      for (const n of slots) {
        const g = getGame(n);
        if (g?.kind === 'local' && g.id === id) setGame(n, null);
      }
      setError('');
      setRevoking(undefined);
      setNotice('已取消文件夹授权。');
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  function apply(action: 'save' | 'create' | 'clear') {
    setNotice('');
    setError('');
    try {
      if (action === 'clear') {
        setGame(slot, null);
        select(undefined);
        setNotice('已清空插槽 ' + slot + '。');
        return;
      }
      let binding: GameBinding;
      if (gameHost) {
        if (draft?.kind !== 'local' || !folders.some((f) => f.id === draft.id))
          throw new Error('请先选择一个已授权的游戏文件夹。');
        binding = draft;
      } else binding = urlGame(input);
      setGame(slot, binding);
      select(binding);
      if (action === 'create' && create) {
        close();
        create(gameCanvas(slot));
      } else setNotice('已保存插槽 ' + slot + '。可在编辑器中插入「网页游戏」并选择该插槽。');
    } catch (err) {
      setError(message(err));
    }
  }
  return (
    <Modal
      title="网页游戏"
      wide
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="games">
        <p>
          请使用自备的网页游戏。画布仅记录插槽编号，不包含游戏、网址或文件路径。游戏存档由游戏自行管理。
        </p>
        <div className="game-slots" role="group" aria-label="选择插槽">
          {slots.map((n) => (
            <button
              key={n}
              aria-pressed={slot === n}
              disabled={busy}
              aria-label={'插槽 ' + n}
              title={getGame(n)?.name || '空插槽'}
              data-used={!!getGame(n)}
              onClick={() => {
                setSlot(n);
                select(getGame(n));
              }}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="game-line">
          <h3>插槽 {slot}</h3>
          {current && (
            <button className="text-button" disabled={busy} onClick={() => apply('clear')}>
              清空插槽
            </button>
          )}
        </div>
        {gameHost ? (
          <>
            <button className="action choose-game" disabled={busy} onClick={() => void choose()}>
              <FolderOpen />
              选择游戏文件夹
            </button>
            <p className="small">选择含 index.html 的静态游戏目录。只授权可信的游戏文件夹。</p>
            {folders.length > 0 && (
              <div className="game-folders" role="group" aria-label="已授权文件夹">
                {folders.map((f) => (
                  <div key={f.id}>
                    <div className="game-line">
                      <button
                        className="game-folder"
                        disabled={busy}
                        aria-pressed={selected === f.id}
                        title={f.name}
                        onClick={() => select({ kind: 'local', id: f.id, name: f.name })}
                      >
                        {selected === f.id ? <Check size={16} /> : <Gamepad2 size={16} />}
                        <span>{f.name}</span>
                      </button>
                      <button
                        className="text-button trash"
                        disabled={busy}
                        onClick={() => setRevoking(f.id)}
                      >
                        取消授权
                      </button>
                    </div>
                    {revoking === f.id && (
                      <div className="game-revoke">
                        <p className="small">所有使用此文件夹的插槽都会清空，原文件保持不变。</p>
                        <div className="game-line">
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() => setRevoking(undefined)}
                          >
                            保留授权
                          </button>
                          <button
                            className="text-button trash"
                            disabled={busy}
                            onClick={() => void forget(f.id)}
                          >
                            确认取消授权
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <label className="field">
              <Globe size={17} />
              <input
                aria-label="游戏网址"
                value={input}
                type="url"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => select({ kind: 'url', url: e.target.value, name: '' })}
                placeholder="https:// 或 http://localhost:端口"
              />
            </label>
            <p className="small">
              输入允许嵌入的 HTTPS 游戏网址，或本机 localhost、127.0.0.1
              地址。网址仅保存在当前浏览器中，在线游戏需要联网。请勿填写含密码或访问令牌的链接。
            </p>
          </>
        )}
        {current && <p className="small">更改插槽会影响本机所有引用它的画布。</p>}
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="game-notice" role="status">
            {notice}
          </p>
        )}
        <div className="row end">
          <button
            className={create ? 'action' : 'action primary'}
            disabled={busy}
            onClick={() => apply('save')}
          >
            保存插槽
          </button>
          {create && (
            <button className="action primary" disabled={busy} onClick={() => apply('create')}>
              <Plus />
              新建游戏画布
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
