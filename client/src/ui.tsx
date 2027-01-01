import { standalone } from './edition';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ArrowLeft, KeyRound, LoaderCircle, X } from 'lucide-react';
import { message, type Mode } from './api';

export function Logo() {
  return (
    <div className="brand">
      <img src="/icon.svg" alt="" width={36} height={36} />
      <strong>桌面画布</strong>
      {standalone && <small className="local-badge">单机版</small>}
    </div>
  );
}

export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={'modal' + (wide ? ' wide' : '')}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="关闭">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Login({
  role,
  onAccess,
}: {
  role: Mode;
  onAccess: (key: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [key, setKey] = useState('');
  const viewer = role === 'viewer';
  const title = viewer ? '连接播放端' : '连接画布库';
  return (
    <div className="center-state">
      <div className="login">
        <Logo />
        <h1>{title}</h1>
        <p>请输入这台服务器的{viewer ? '播放' : '管理'}令牌。令牌仅保留在当前标签页中。</p>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!key.trim() || busy) return;
            setBusy(true);
            setError('');
            try {
              await onAccess(key.trim());
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            <KeyRound />
            <input
              aria-label={viewer ? '播放令牌' : '管理令牌'}
              type="password"
              autoComplete="off"
              autoFocus
              required
              placeholder={viewer ? '播放令牌' : '管理令牌'}
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          {error && (
            <p className="warning" role="alert">
              {error}
            </p>
          )}
          <button className="primary action" disabled={!key.trim() || busy}>
            {busy ? <LoaderCircle className="spin" /> : null}
            {title}
            <ArrowRight />
          </button>
        </form>
        <a className="text-button" href={viewer ? '#/' : '#/display'}>
          {viewer ? <ArrowLeft /> : null}
          {viewer ? '返回画布库' : '仅打开播放端'}
        </a>
      </div>
    </div>
  );
}

export function Loading({ children }: { children: ReactNode }) {
  return (
    <div className="center-state" role="status">
      <LoaderCircle className="spin" />
      {children}
    </div>
  );
}

export function ErrorScreen({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div className="center-state">
      <Logo />
      <p role="alert">{text}</p>
      <button className="action" onClick={retry}>
        {standalone ? '重试' : '重新连接'}
      </button>
    </div>
  );
}
