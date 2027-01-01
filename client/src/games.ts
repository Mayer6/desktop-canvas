import { standalone } from './edition';

type Folder = { id: string; name: string };
type GameHost = {
  pickGame(): Promise<Folder | null>;
  listGames(): Promise<Folder[]>;
  forgetGame(id: string): Promise<void>;
  mode?: string;
};
export type GameBinding = ({ kind: 'local' } & Folder) | { kind: 'url'; url: string; name: string };

export const gameHost =
  standalone && typeof window !== 'undefined'
    ? (window as Window & { desktopCanvas?: GameHost }).desktopCanvas
    : undefined;

const key = (slot: string) => 'desktop-canvas.game.' + slot;
function checked(slot: string, game: GameBinding): GameBinding {
  if (!/^[1-8]$/.test(slot)) throw new Error('请选择游戏插槽');
  if (game.kind === 'local' && gameHost && /^[a-f0-9]{32}$/.test(game.id))
    return { kind: 'local', id: game.id, name: String(game.name).slice(0, 120) };
  if (game.kind === 'url' && !gameHost && typeof game.url === 'string' && game.url.length <= 2048) {
    const url = URL.parse(game.url);
    if (
      url &&
      !url.username &&
      !url.password &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) &&
      url.origin !== location.origin
    ) {
      return { kind: 'url', url: url.href, name: String(game.name || url.hostname).slice(0, 120) };
    }
  }
  throw new Error('请使用可信的 HTTPS 游戏网址或本机 localhost 地址，网址中不能带账号密码。');
}
export function getGame(slot: string): GameBinding | undefined {
  if (!standalone) return;
  try {
    const saved = localStorage.getItem(key(slot));
    return saved ? checked(slot, JSON.parse(saved)) : undefined;
  } catch {
    return;
  }
}
export function setGame(slot: string, game: GameBinding | null) {
  if (!standalone || !/^[1-8]$/.test(slot)) throw new Error('此版本或插槽不支持网页游戏');
  if (game) localStorage.setItem(key(slot), JSON.stringify(checked(slot, game)));
  else localStorage.removeItem(key(slot));
  window.dispatchEvent(new Event('canvas-game-change'));
}
