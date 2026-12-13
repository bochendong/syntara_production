import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CodeXml, Copy, WrapText } from 'lucide-react';
import { ChatPython, type PythonControls } from './ChatPython';
import {
  chatCodeLanguage,
  codeLanguageColor,
  codeLanguageLabel,
  highlightCodeLines,
} from './code-highlight';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 旧 WebView 没有 clipboard API 时退回 execCommand。
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/** 聊天代码块。Python 的行号和源码同行，折行时仍能定位到执行行。 */
export const ChatCodeBlock = memo(function ChatCodeBlock({
  code,
  language,
  activeLine,
}: {
  code: string;
  language: string;
  activeLine?: number;
}) {
  const displayLanguage = chatCodeLanguage(code, language);
  if (
    displayLanguage === 'python' &&
    activeLine === undefined &&
    code.trim() &&
    !/^\s*(?:\[[-+\d., |]+\]|-?\d+(?:\.\d+)?|-?\d+\s*[<>!=]=?\s*-?\d+)\s*$/.test(code)
  ) {
    return (
      <ChatPython key={code} source={code.replace(/\n+$/, '')}>
        {(lab) => (
          <CodeFrame
            code={lab.code}
            displayLanguage={displayLanguage}
            activeLine={lab.line}
            lab={lab}
          />
        )}
      </ChatPython>
    );
  }
  return <CodeFrame code={code} displayLanguage={displayLanguage} activeLine={activeLine} />;
});

function CodeFrame({
  code,
  displayLanguage,
  activeLine,
  lab,
}: {
  code: string;
  displayLanguage: string;
  activeLine?: number;
  lab?: PythonControls;
}) {
  const python = displayLanguage === 'python';
  const [wrap, setWrap] = useState(false);
  const lines = useMemo(
    () => highlightCodeLines(code.replace(/\n+$/, ''), displayLanguage),
    [code, displayLanguage],
  );
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleCopy = async () => {
    if (!(await copyText(code.replace(/\n+$/, '')))) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  // Short values and trace diagrams don't need the full editor chrome.
  const compact = code.trim();
  const plain = /^(?:text|plain|plaintext|txt)?$/i.test(displayLanguage);
  const value =
    /^(?:(?:[a-zA-Z_]\w*\s*=\s*)?(?:\[[-+\d., |]+\]|-?\d+(?:\.\d+)?)|-?\d+\s*[<>!=]=?\s*-?\d+)$/.test(
      compact,
    );
  const diagram = lines.length <= 6 && /^\s*\[[-\d, |+]+\]/m.test(compact);
  const brief =
    !lab &&
    compact.length <= 360 &&
    ((plain && (lines.length === 1 || diagram)) || (value && python));
  const copyButton = (
    <button
      type="button"
      className={`chat-code-copy${copied ? ' is-copied' : ''}`}
      onClick={handleCopy}
      aria-label={copied ? '已复制' : '复制代码'}
    >
      {copied ? <Check size={14} strokeWidth={2.4} /> : <Copy size={14} strokeWidth={2} />}
      {!brief && <span>{copied ? '已复制' : '复制'}</span>}
    </button>
  );
  if (brief) {
    if (!compact) return null;
    return (
      <div className="chat-snippet">
        <pre>
          <code>{code}</code>
        </pre>
        {copyButton}
      </div>
    );
  }

  return (
    <figure className="chat-code" data-language={displayLanguage || undefined}>
      <header className="chat-code-bar">
        <span className="chat-code-tab">
          {python ? (
            <CodeXml size={17} aria-hidden />
          ) : (
            <span
              className="chat-code-dot"
              style={{ background: codeLanguageColor(displayLanguage) }}
            />
          )}
          {codeLanguageLabel(displayLanguage)}
        </span>
        {lab?.tools}
        {python && (
          <button
            type="button"
            className="chat-code-wrap"
            aria-label="自动换行"
            title={wrap ? '关闭自动换行' : '自动换行'}
            aria-pressed={wrap}
            onClick={() => setWrap((v) => !v)}
          >
            <WrapText size={16} aria-hidden />
          </button>
        )}
        {copyButton}
      </header>
      {lab?.editor ? (
        lab.editor(wrap)
      ) : (
        <div className="chat-code-body">
          {!python && (
            <div className="chat-code-gutter" aria-hidden>
              {lines.map((_, index) => (
                <span key={index}>{index + 1}</span>
              ))}
            </div>
          )}
          <pre className="chat-code-pre" data-wrap={python && wrap ? 'true' : undefined}>
            <code>
              {lines.map((tokens, index) => (
                <span
                  key={index}
                  className={
                    activeLine === index + 1 ? 'chat-code-line is-active' : 'chat-code-line'
                  }
                  aria-current={activeLine === index + 1 ? 'step' : undefined}
                >
                  {lab ? (
                    <button
                      type="button"
                      className="chat-code-number cpy-line"
                      aria-label={'选择第 ' + (index + 1) + ' 行'}
                      title="选择此行向 Agent 提问"
                      data-line={index + 1}
                      onClick={() => lab.selectLine(index + 1)}
                    />
                  ) : (
                    python && (
                      <span className="chat-code-number" aria-hidden data-line={index + 1} />
                    )
                  )}
                  <span className="chat-code-source">
                    {tokens.map((token, tokenIndex) =>
                      token.kind === 'plain' ? (
                        token.text
                      ) : (
                        <span key={tokenIndex} className={`tk-${token.kind}`}>
                          {token.text}
                        </span>
                      ),
                    )}
                    {'\n'}
                  </span>
                </span>
              ))}
            </code>
          </pre>
        </div>
      )}
      {lab?.panel}
    </figure>
  );
}
