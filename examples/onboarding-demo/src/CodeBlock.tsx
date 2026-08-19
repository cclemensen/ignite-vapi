import { useEffect, useRef, useState } from 'react';

export interface CodeBlockProps {
  code: string;
  title?: string;
  language?: string;
}

type CopyState = 'idle' | 'copied' | 'failed';

const RESET_MS = 2000;

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The async API needs a secure, focused document; fall back to a selection copy.
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      document.body.append(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      return copied;
    } catch {
      return false;
    }
  }
}

export function CodeBlock({ code, title, language }: CodeBlockProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const flash = (next: CopyState) => {
    setCopyState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopyState('idle'), RESET_MS);
  };

  const copy = async () => {
    flash((await copyToClipboard(code)) ? 'copied' : 'failed');
  };

  const label = copyState === 'copied' ? 'Copied ✓' : copyState === 'failed' ? 'Copy failed' : 'Copy';

  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-title">{title ?? language ?? 'Code'}</span>
        <div className="code-head-right">
          {language ? <span className="code-lang">{language}</span> : null}
          <button
            type="button"
            className={copyState === 'copied' ? 'code-copy code-copy-done' : 'code-copy'}
            onClick={() => void copy()}
            aria-label={`Copy ${title ?? 'code'} to clipboard`}
          >
            {label}
          </button>
        </div>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}
