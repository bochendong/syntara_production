import { ArchivedPractice } from '../src/components/chat-rich/ArchivedPractice';
import { savePractice, type PracticeCopy } from '../src/data/chat-temporary-files';
import {
  StudyContext,
  useStudySession,
  type StudyOptions,
} from '../src/components/chat-rich/StudyWorkspace';
import { WorkspaceFrame, useCoursePreview, type Source } from '../src/components/WorkspaceFrame';
import { LiveFiles, openSample, sampleScope, sampleMaterial } from './live-workspace';
import { FolderOpen } from 'lucide-react';
import type { WorkspaceAgentAccess } from '../src/ai/types';
import { AgentAccessPicker } from '../src/components/AgentAccessPicker';
import {
  ChatInteraction,
  useInteractionLog,
  type InteractionTurn,
} from '../src/components/chat-rich/chat-interaction';
import { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUp, RotateCcw, Plus, Square, Activity } from 'lucide-react';
import { ChatRichText } from '../src/components/chat-rich/ChatRichText';
import { browserChat } from '../src/data/browser-platform';
import { setBrowserAccount } from '../src/data/browser-runtime';
import type { NativeChatPayload } from '../src/ai/types';
import type { NativeMessageMetadata } from '../src/domain/teaching';
import 'katex/dist/katex.min.css';
import '../src/components/marble-tokens.css';
import '../src/styles.css';
import './live-chat.css';

type Turn = {
  input: NativeChatPayload;
  sourceId?: string;
  at: string;
  ms: number;
  first: number | null;
  events: number;
  answer: { text: string; metadata?: NativeMessageMetadata };
};
const prompt = '能给我讲一下 selcetion sort 吗';
const seconds = (n: number | null) => (n == null ? '—' : (n / 1000).toFixed(2) + ' s');

function LiveChat({ sample }: { sample: Turn | null }) {
  const interactions = useInteractionLog('preview');
  const preview = useCoursePreview();
  const [archive, setArchive] = useState<PracticeCopy | null>(null);
  useEffect(() => {
    if (sample)
      void savePractice(sampleScope, 'preview', {
        id: sample.input.requestId,
        createdAt: Date.now(),
        ...sample.answer,
      }).catch(() => setError('练习未能写入本机。'));
  }, [sample]);
  const [access, setAccess] = useState<WorkspaceAgentAccess>('confirm');
  const [details, setDetails] = useState(false);
  const [compact, setCompact] = useState(() => window.innerWidth < 860);
  const [generating, setGenerating] = useState(false);
  const session = useStudySession('local-preview');
  useEffect(() => {
    const resize = () => setCompact(window.innerWidth < 860);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const [initial] = useState(() =>
    location.pathname === '/activities' && !compact ? preview.showPractice : null,
  );
  useEffect(() => {
    initial?.();
  }, [initial]);
  const [past, setPast] = useState<Turn[]>([]);
  const [turn, setTurn] = useState(sample);
  const [question, setQuestion] = useState(sample ? '' : prompt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [raw, setRaw] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const started = useRef(0);
  const model = turn?.answer.metadata?.model;
  const complete = !!model;
  const history = turn?.input.messages ?? [];
  const last = history.at(-1)?.text;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(
      () => setTurn((t) => (t ? { ...t, ms: performance.now() - started.current } : null)),
      250,
    );
    return () => window.clearInterval(timer);
  }, [busy]);
  async function generate(source: Source, type: string) {
    setGenerating(true);
    try {
      const material = await sampleMaterial(source);
      if (!material.text) throw Error();
      if (compact) preview.hide();
      else preview.setExpanded(false);
      await send(
        false,
        {
          prompt:
            '请根据《' +
            source.name +
            '》的内容，在聊天中生成' +
            type +
            '，在开头注明工作空间来源。请用原创练习，不要直接透露答案。',
          practice: true,
        },
        { source, ...material },
      );
    } catch {
      setError('无法读取当前资料。');
    } finally {
      setGenerating(false);
    }
  }
  const selected = preview.tabs.find((tab) => tab.id === preview.active);
  const study: StudyOptions = {
    course: 'CSC 108',
    scope: sampleScope,
    visible: preview.practice,
    onSource: (row) => {
      if (row.sourceId)
        void openSample(preview, row.sourceId).catch(() => setError('资料已不可用。'));
    },
    open: preview.showPractice,
    session,
    onPractice:
      !busy && !generating && selected ? (type) => void generate(selected, type) : undefined,
  };
  async function send(
    retry = false,
    entry?: InteractionTurn,
    material?: { source: Source; text: string; images?: NativeChatPayload['images'] },
  ) {
    if (controller.current) return;
    const value = retry ? last : entry?.prompt || question.trim();
    if (!value) return;
    const messages: NativeChatPayload['messages'] = retry
      ? history.slice(0, -1)
      : turn && complete
        ? ([...history, { role: 'assistant', text: turn.answer.text.slice(0, 6000) }].slice(
            -6,
          ) as NativeChatPayload['messages'])
        : [];
    const requestId = crypto.randomUUID();
    const input: NativeChatPayload = {
      requestId,
      scope: 'course',
      course: { code: 'CSC108', name: 'UTSG CSC 108', language: 'zh-CN' },
      supportsSelectionSort: true,
      supportsInlineQuiz: true,
      supportsActivities: true,
      interaction: retry ? turn?.input.interaction : material ? undefined : interactions.read(),
      images: retry
        ? turn?.input.images
        : (material?.images ??
          (entry?.image
            ? [
                {
                  name: entry.image.name,
                  mimeType: entry.image.mimeType,
                  dataBase64: entry.image.dataBase64,
                },
              ]
            : undefined)),
      surface: 'desktop',
      messages: [...messages, { role: 'user', text: value }],
      context: {
        workspace: retry
          ? turn?.input.context.workspace
          : material
            ? {
                access: 'read',
                results: [
                  {
                    folder: material.source.kind === 'note' ? '讲义' : '笔记',
                    title: material.source.name.slice(0, 300),
                    text: material.text.slice(0, 4800),
                  },
                ],
              }
            : undefined,
        notes: [],
        memories: [],
        calendar: [],
        attempts: [],
        problems: [],
      },
    };
    const abort = new AbortController();
    controller.current = abort;
    started.current = performance.now();
    const elapsed = () => performance.now() - started.current;
    const current: Turn = {
      at: new Date().toISOString(),
      input,
      sourceId: retry ? turn?.sourceId : material?.source.id,
      ms: 0,
      events: 0,
      first: null,
      answer: { text: '' },
    };
    if (!retry && turn && complete) setPast((previous) => [...previous, turn]);
    setBusy(true);
    setTurn({ ...current });
    setError('');
    if (!entry && !retry) setQuestion('');
    setRaw(false);
    requestAnimationFrame(() =>
      scroll.current?.querySelector('.lc-turn:last-of-type')?.scrollIntoView({ block: 'start' }),
    );
    let frame = 0;
    try {
      const response = await browserChat(
        { requestId, responseStrength: 'medium', payload: input },
        (event) => {
          if (event.event !== 'text_delta') return;
          const delta = (event.data as { delta?: string }).delta;
          if (!delta) return;
          current.first ??= elapsed();
          current.events++;
          current.answer = { text: current.answer.text + delta };
          if (!frame)
            frame = requestAnimationFrame(() => {
              frame = 0;
              setTurn({ ...current, ms: elapsed() });
            });
        },
        abort.signal,
      );
      const result = response.finalEvent as { requestId: string; assistantMessage: Turn['answer'] };
      if (result.requestId !== requestId || !result.assistantMessage.metadata?.model)
        throw Error('未收到完整的模型信息。');
      if (interactions.read() === input.interaction) interactions.clear();
      current.answer = result.assistantMessage;
      if (current.sourceId) {
        for (const evidence of current.answer.metadata?.evidence ?? []) {
          if (evidence.metadata?.workspaceFolder) {
            evidence.sourceId = current.sourceId;
            evidence.metadata.workspaceNumber = 1;
          }
        }
      }
      await savePractice(sampleScope, 'preview', {
        id: requestId,
        createdAt: Date.now(),
        ...current.answer,
      }).catch(() => setError('练习未能写入本机。'));
    } catch (e) {
      setError(
        abort.signal.aborted ? '已停止生成。' : e instanceof Error ? e.message : '未收到回复。',
      );
      if (!entry && !retry) setQuestion(value);
    } finally {
      cancelAnimationFrame(frame);
      setTurn({ ...current, ms: elapsed() });
      setBusy(false);
      controller.current = null;
    }
  }
  return (
    <div
      className={
        'live-shell' +
        (preview.shown ? ' is-split' : '') +
        (preview.expanded || compact ? ' is-overlay' : '')
      }
    >
      <main className="lc" inert={preview.shown && (preview.expanded || compact)}>
        <header className="lc-head">
          <strong>Syntara</strong>
          <span>CSC 108</span>
          <button className="lc-local" aria-expanded={details} onClick={() => setDetails(!details)}>
            <Activity size={14} />
            API 实测
          </button>
          <button
            type="button"
            onClick={() => (preview.shown ? preview.hide() : preview.reopen())}
            aria-expanded={preview.shown}
          >
            <FolderOpen size={15} />
            工作空间
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setArchive(null);
              setTurn(null);
              preview.browse();
              preview.hide();
              setPast([]);
              interactions.clear();
              setError('');
              setQuestion('');
              setRaw(false);
            }}
          >
            <Plus size={15} />
            新对话
          </button>
        </header>
        <div className="lc-body" ref={scroll}>
          <div className="lc-wrap">
            <aside hidden={!details}>
              <strong>
                <Activity size={16} />
                调用详情
              </strong>
              <div className="lc-status" role="status">
                {busy
                  ? '正在请求模型'
                  : error
                    ? '请求未完成'
                    : turn === sample && turn
                      ? '上次实测记录'
                      : turn
                        ? '本次请求已完成'
                        : '等待发送'}
              </div>
              <dl>
                <dt>模型</dt>
                <dd>{model?.model?.replace(/^openai:/, '') ?? '—'}</dd>
                <dt>首段延迟</dt>
                <dd>{seconds(turn?.first ?? null)}</dd>
                <dt>耗时</dt>
                <dd>{seconds(turn?.ms ?? null)}</dd>
                <dt>输入 / 输出 tokens</dt>
                <dd>
                  {model ? (model.inputTokens ?? '—') + ' / ' + (model.outputTokens ?? '—') : '—'}
                </dd>
                <dt>文本片段</dt>
                <dd>{turn?.events ?? '—'}</dd>
              </dl>
              {turn && (
                <>
                  <small>{new Date(turn.at).toLocaleString('zh-CN', { hour12: false })}</small>
                  <details>
                    <summary>请求与返回 JSON</summary>
                    <pre>
                      {JSON.stringify(
                        {
                          strength: 'medium',
                          input: {
                            ...turn.input,
                            images: turn.input.images?.map(({ name, mimeType }) => ({
                              name,
                              mimeType,
                            })),
                          },
                          answer: turn.answer,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </>
              )}
              <p>本地运行课程 Agent。仅发送本页对话和主动选取的资料。每次发送都会使用 API 额度。</p>
            </aside>
            <section>
              <StudyContext.Provider value={study}>
                <ChatInteraction.Provider
                  value={{
                    report: interactions.report,
                    ask: busy ? undefined : (prompt, image) => void send(false, { prompt, image }),
                  }}
                >
                  {turn ? (
                    [...past, turn].map((item) => (
                      <div
                        data-message-id={item.input.requestId}
                        key={item.input.requestId}
                        className="lc-turn"
                      >
                        <div className="lc-question">
                          {item.input.messages.at(-1)?.text}
                          {item.input.images?.map((image) => (
                            <img
                              key={image.name}
                              alt={image.name}
                              src={'data:' + image.mimeType + ';base64,' + image.dataBase64}
                            />
                          ))}
                        </div>
                        <div className="lc-tools">
                          <strong>Syntara</strong>
                          {turn === item && (
                            <>
                              <button aria-pressed={raw} onClick={() => setRaw(!raw)}>
                                {raw ? '查看排版' : '查看原文'}
                              </button>
                              <button disabled={busy} onClick={() => void send(true)}>
                                <RotateCcw size={14} />
                                重新请求
                              </button>
                            </>
                          )}
                        </div>
                        {item.answer.text ? (
                          <>
                            {turn === item && raw && (
                              <pre className="lc-raw">{item.answer.text}</pre>
                            )}
                            <div hidden={turn === item && raw}>
                              <ChatRichText
                                workspace={item.answer.metadata?.evidence?.filter(
                                  (e) => !!e.metadata?.workspaceFolder,
                                )}
                                onOpenWorkspace={study.onSource}
                                text={item.answer.text}
                                streaming={turn === item && busy}
                              />
                            </div>
                          </>
                        ) : busy ? (
                          <p>等待模型返回第一段文字…</p>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <h2>想问 CSC 108 的什么问题？</h2>
                  )}
                  {archive && (
                    <ArchivedPractice item={archive} study={study} close={() => setArchive(null)} />
                  )}
                </ChatInteraction.Provider>
              </StudyContext.Provider>
              {error && <p role="alert">{error}</p>}
            </section>
          </div>
        </div>
        <footer>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              rows={2}
              aria-label="问题"
              maxLength={6000}
              placeholder={complete ? '继续追问，或点「新对话」重新开始' : '问 CSC 108 一个问题'}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <AgentAccessPicker value={access} onChange={setAccess} />
            {busy ? (
              <button
                type="button"
                key="stop"
                aria-label="停止请求"
                onClick={() => controller.current?.abort()}
              >
                <Square size={15} fill="currentColor" />
              </button>
            ) : (
              <button type="submit" key="send" aria-label="发送" disabled={!question.trim()}>
                <ArrowUp size={19} />
              </button>
            )}
          </form>
        </footer>
      </main>
      <WorkspaceFrame study={study} preview={preview} compact={compact} agentAccess={access}>
        <LiveFiles
          preview={preview}
          restore={(item) => {
            if (compact) preview.hide();
            else preview.setExpanded(false);
            const original = Array.from(
              scroll.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [],
            ).find((node) => 'practice:' + node.dataset.messageId === item.id);
            if (original) {
              setRaw(false);
              requestAnimationFrame(() => original.scrollIntoView({ block: 'start' }));
              return;
            }
            setArchive(item);
          }}
        />
      </WorkspaceFrame>
    </div>
  );
}

// A local label for browserChat. The isolated server never reads account headers.
setBrowserAccount('local-preview');
fetch(
  location.pathname === '/activities'
    ? '/activities.json'
    : location.pathname === '/quiz'
      ? '/quiz.json'
      : '/sample.json',
  { cache: 'no-store' },
)
  .then((res) => res.json())
  .catch(() => null)
  .then((sample) => {
    createRoot(document.getElementById('root')!).render(<LiveChat sample={sample} />);
  });
