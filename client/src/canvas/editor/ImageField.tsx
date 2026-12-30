import { useEffect, useRef, useState } from 'react';
import { imageTypes, readCanvasImage } from '../image';

export function ImageField({
  value,
  disabled,
  onChange,
}: {
  value?: string;
  disabled: boolean;
  onChange: (url: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const current = useRef(onChange);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    current.current = onChange;
  }, [onChange]);
  async function select(file: File) {
    setBusy(true);
    setMessage('');
    try {
      const data = await readCanvasImage(file);
      if (input.current && !input.current.disabled) current.current(data);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '无法读取图片');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cv-field">
      <span>本地图片</span>
      <input
        type="file"
        hidden
        ref={input}
        aria-label="选择本地图片"
        accept={imageTypes.join(',')}
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void select(file);
        }}
      />
      <button
        type="button"
        className="cv-image-picker"
        onClick={() => input.current?.click()}
        disabled={disabled || busy}
      >
        {busy ? '处理中…' : value ? '替换图片' : '选择图片'}
      </button>
      <small className="cv-hint">
        支持 PNG、JPEG、WebP、GIF。图片随画布保存，较大的静态图会自动缩小。
      </small>
      {message && <span role="alert">{message}</span>}
    </div>
  );
}
