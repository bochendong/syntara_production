import { useEffect, useId, useRef, useState } from 'react';
import { Play, LoaderCircle, Download, Clapperboard, ChartSpline, ChevronDown } from 'lucide-react';
import Dexie from 'dexie';
import { fileDigest } from '../lib/file-digest';
import './chat-video.css';

const db = new Dexie('syntara.chat-video.v1');
db.version(1).stores({ clips: 'id,created' });
type Mode = 'motion' | 'quick';
type Clip = { mode?: Mode; id: string; created: number; blob: Blob; title: string };
const clips = db.table<Clip, string>('clips');
type Props = {
  scope: string;
  messageId: string;
  question: string;
  reply: string;
  available: boolean;
};
const jobs = new Map<string, Promise<Clip>>();
async function make(id: string, { scope, question, reply }: Props, mode: Mode) {
  const { requestChatVideo } = await import('../data/workspace-cloud');
  const result = await requestChatVideo(
    scope,
    { question: question.slice(0, 4000), reply: reply.slice(0, 20000), mode },
    AbortSignal.timeout(mode === 'motion' ? 365000 : 165000),
  );
  const clip = { ...result, mode, id, created: Date.now() };
  await db
    .transaction('rw', clips, async () => {
      await clips.put(clip);
      const old = await clips.orderBy('created').reverse().offset(24).primaryKeys();
      await clips.bulkDelete(old);
    })
    .catch(() => undefined);
  return clip;
}
export function ChatVideo(props: Props) {
  const { scope, messageId, question, reply, available } = props;
  const [id, setId] = useState('');
  const [clip, setClip] = useState<Clip>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const [confirmed, confirm] = useState(false);
  const optionsId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let active = true;
    setClip(undefined);
    setId('');
    setError('');
    setBusy(false);
    confirm(false);
    void (async () => {
      const key = await fileDigest(
        new TextEncoder().encode(JSON.stringify([scope, messageId, question, reply])).buffer,
      );
      const cached = await clips.get(key).catch(() => undefined);
      if (!active) return;
      setId(key);
      const running = jobs.get(key);
      if (!running) {
        setClip(cached);
        return;
      }
      setBusy(true);
      try {
        const ready = await running;
        if (active) setClip(ready);
      } catch {
        if (active) setError('生成未完成，请重试。');
      } finally {
        if (active) setBusy(false);
      }
    })().catch(() => {
      if (active) setError('请在安全连接下使用视频讲解。');
    });
    return () => {
      active = false;
    };
  }, [scope, messageId, question, reply]);
  useEffect(() => {
    if (!clip) {
      setUrl('');
      return;
    }
    const src = URL.createObjectURL(clip.blob);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [clip]);
  async function run(mode: Mode) {
    if (!id || busy || !available) return;
    setBusy(true);
    setError('');
    confirm(false);
    let task = jobs.get(id);
    if (!task) {
      task = make(id, props, mode).finally(() => jobs.delete(id));
      jobs.set(id, task);
    }
    try {
      setClip(await task);
    } catch (e) {
      setError(e instanceof Error ? e.message : '视频生成未完成，请重试。');
    } finally {
      setBusy(false);
    }
  }
  function entry() {
    return (
      <div
        className="chat-film-entry"
        onKeyDown={(e) => {
          if (confirmed && e.key === 'Escape') {
            e.stopPropagation();
            confirm(false);
            trigger.current?.focus();
          }
        }}
      >
        <div className="chat-film-row">
          <span className="chat-film-icon" aria-hidden="true">
            <Play size={12} fill="currentColor" />
          </span>
          <strong>{clip ? '制作原创动画' : '视频讲解'}</strong>
          {busy ? (
            <span role="status">
              <LoaderCircle size={15} />
              制作中…
            </span>
          ) : (
            <button
              type="button"
              ref={trigger}
              className="chat-film-trigger"
              disabled={!id}
              aria-label={confirmed ? '收起视频讲解选项' : error ? '重试视频讲解' : '生成视频讲解'}
              aria-expanded={confirmed}
              aria-controls={confirmed ? optionsId : undefined}
              onClick={() => confirm(!confirmed)}
            >
              {confirmed ? '收起' : error ? '重试' : '生成'}
              <ChevronDown aria-hidden size={14} />
            </button>
          )}
        </div>
        {confirmed && (
          <div id={optionsId} className="chat-film-options">
            <button type="button" onClick={() => void run('motion')}>
              <Clapperboard size={17} />
              生成原创动画
            </button>
            {!clip && (
              <button type="button" onClick={() => void run('quick')}>
                <ChartSpline size={17} />
                快速绘制坐标图
              </button>
            )}
            <span className="chat-film-note">
              生成带配音的视频会消耗 AI 额度，可能需要几分钟。视频保存在本设备。
            </span>
          </div>
        )}
        {error && !confirmed && <small role="alert">{error}</small>}
      </div>
    );
  }
  if (clip && clip.id === id && url)
    return (
      <figure className="chat-film">
        <video src={url} controls playsInline preload="metadata" aria-label={clip.title} />
        <figcaption>
          <strong>{clip.title}</strong>
          <span>AI 生成 · 含合成配音</span>
          <a
            title="下载视频"
            aria-label="下载视频"
            download={clip.title.replace(/[\\/:*?"<>|]/g, '') + '.mp4'}
            href={url}
          >
            <Download size={16} />
          </a>
        </figcaption>
        {clip.mode !== 'motion' && available && entry()}
      </figure>
    );
  if (!available && !busy) return null;
  return entry();
}
