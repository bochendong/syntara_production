import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  ArrowUpRight,
  BookOpenCheck,
  ChevronRight,
  NotebookPen,
  PanelRightOpen,
} from 'lucide-react';
import type { NativeTeachingEvidence } from '../../domain/teaching';
import { saveWorkspaceFile } from '../../data/workspace-files';
import type { HandwritingPage } from '../../data/handwriting-draft';
import type { CourseFolder, WorkspaceFileKind } from '../../lib/course-files';
import WorkspaceSaveDialog from '../WorkspaceSaveDialog';
import { ChatInteraction, useChatInteraction } from './chat-interaction';
import { describeStudy, studyText, type StudyInfo } from './study-records';
import type { splitSegments } from './chat-segments';
import './study-workspace.css';
import '../word-editor.css';

function sourceLabel(item: NativeTeachingEvidence) {
  return (item.metadata?.workspaceFolder ?? '资料') + ' · ' + item.title;
}
type Entry = {
  ink?: HandwritingPage;
  node: HTMLElement;
  info: StudyInfo;
  summary: string;
  sources: NativeTeachingEvidence[];
};
type Snapshot = { rows: Entry[]; active: HTMLElement | null };
function createStudy(scope: string | null) {
  let value: Snapshot = { rows: [], active: null };
  const listeners = new Set<() => void>();
  function publish(next: Snapshot) {
    value = next;
    listeners.forEach((listener) => listener());
  }
  return {
    scope,
    subscribe(callback: () => void) {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    read: () => value,
    register(row: Entry) {
      const rows = [...value.rows, row].sort((a, b) =>
        a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
      );
      publish({ ...value, rows });
      return () =>
        publish({
          active: value.active === row.node ? null : value.active,
          rows: value.rows.filter((r) => r.node !== row.node),
        });
    },
    archiveInk(node: HTMLElement, ink: HandwritingPage) {
      publish({
        active: node,
        rows: value.rows.map((row) => (row.node === node ? { ...row, ink } : row)),
      });
    },
    select(node: HTMLElement, summary?: string) {
      publish({
        active: node,
        rows:
          summary === undefined
            ? value.rows
            : value.rows.map((r) =>
                r.node === node ? { ...r, summary: summary.slice(0, 3200) } : r,
              ),
      });
    },
  };
}
export function useStudySession(scope: string | null) {
  return useMemo(() => createStudy(scope), [scope]);
}
type Session = ReturnType<typeof useStudySession>;
export type StudyOptions = {
  session: Session;
  scope: string;
  course: string;
  open: () => void;
  visible: boolean;
  onSource?: (item: NativeTeachingEvidence) => void;
  onPractice?: (request: string) => void;
};
export const StudyContext = createContext<StudyOptions | null>(null);
export function StudyItem({
  segment,
  children,
  sources,
}: {
  segment: ReturnType<typeof splitSegments>[number];
  children: ReactNode;
  sources: NativeTeachingEvidence[];
}) {
  const study = useContext(StudyContext);
  const actions = useChatInteraction();
  const node = useRef<HTMLDivElement>(null);
  const enabled = !!study;
  const info = useMemo(() => (enabled ? describeStudy(segment) : null), [segment, enabled]);
  const session = study?.session;
  const getSources = useEffectEvent(() => sources);
  useEffect(() => {
    if (!session || !node.current || !info) return;
    return session.register({
      node: node.current,
      info,
      summary: '',
      sources: getSources(),
    });
  }, [info, session]);
  if (!info || !study) return children;
  return (
    <div className="study-item" ref={node} tabIndex={-1}>
      <ChatInteraction.Provider
        value={{
          ...actions,
          archiveInk: (ink) => {
            if (node.current) study.session.archiveInk(node.current, ink);
          },
          report: (text) => {
            actions.report(text);
            if (node.current) study.session.select(node.current, text);
          },
        }}
      >
        {children}
      </ChatInteraction.Provider>
      <div className="study-links">
        <button
          type="button"
          onClick={() => {
            if (node.current) study.session.select(node.current);
            study.open();
          }}
        >
          <PanelRightOpen size={14} />
          练习记录
        </button>
      </div>
    </div>
  );
}
export function StudyToggle({ study, browse }: { study: StudyOptions; browse: () => void }) {
  const { rows } = useSyncExternalStore(study.session.subscribe, study.session.read);
  if (!rows.length && !study.visible) return null;
  return (
    <button
      type="button"
      className="study-toggle"
      aria-pressed={study.visible}
      aria-label="本次练习"
      title="本次练习"
      onClick={study.visible ? browse : study.open}
    >
      <BookOpenCheck size={16} />
      <span>练习</span>
      {rows.length}
    </button>
  );
}
export function StudyPanel({
  study,
  back,
  readOnly,
  openFile,
}: {
  study: StudyOptions;
  back: () => void;
  readOnly: boolean;
  openFile: (
    id: string,
    name: string,
    file: File,
    folder: CourseFolder,
    kind: WorkspaceFileKind,
  ) => void;
}) {
  const { rows, active } = useSyncExternalStore(study.session.subscribe, study.session.read);
  const [saving, setSaving] = useState<{ id: string; entry: Entry }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  function jump(row: Entry) {
    study.session.select(row.node);
    back();
    requestAnimationFrame(() => {
      row.node.scrollIntoView({ block: 'start', behavior: 'instant' });
      row.node.focus({ preventScroll: true });
    });
  }
  async function save(name: string, folder: CourseFolder) {
    if (!saving || readOnly || busy) return;
    setBusy(true);
    setError('');
    try {
      const { info, summary, sources, ink } = saving.entry;
      const kind = ink ? 'ink' : 'doc';
      let file: File;
      if (ink) {
        const { encodeNotebook } = await import('../../lib/ink-notebook');
        const blob = encodeNotebook({ key: saving.id, pages: [ink], activePageId: ink.imageId });
        file = new File([blob], name, { type: blob.type });
      } else {
        const { writeParagraphs } = await import('../../ai/workspace-word');
        const bytes = await writeParagraphs(studyText(info, summary, sources.map(sourceLabel)));
        file = new File([bytes], name, {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
      }
      if (!alive.current) return;
      await saveWorkspaceFile(study.scope, saving.id, name, file, folder, kind);
      if (!alive.current) return;
      setSaving(undefined);
      openFile(saving.id, name, file, folder, kind);
    } catch {
      setError('保存失败，请检查笔记文件夹后重试。');
    } finally {
      setBusy(false);
    }
  }
  const count = rows.filter((row) => row.summary).length;
  return (
    <div className="study-panel">
      <header>
        <strong>本次练习</strong>
        <span>
          已操作 {count} / {rows.length}
        </span>
      </header>
      <div className="study-meter">
        <i style={{ width: (count / Math.max(1, rows.length)) * 100 + '%' }} />
      </div>
      <div className="study-list" ref={list}>
        {!rows.length && <p>这段聊天里的互动练习会显示在这里。</p>}
        {rows.map((row, i) => (
          <div key={i} aria-current={active === row.node} className="study-row">
            <button
              type="button"
              className="study-jump"
              onClick={() => jump(row)}
              title="跳到聊天中的这道练习"
            >
              <span className={row.summary ? 'is-used' : ''}>{String(i + 1).padStart(2, '0')}</span>
              <div>
                <small>{row.info.category}</small>
                <strong>{row.info.title}</strong>
              </div>
              <ChevronRight size={16} />
            </button>
            {row.summary && <div className="study-summary">{row.summary}</div>}
            {active === row.node &&
              study.onSource &&
              row.sources.map((source, index) => (
                <button
                  key={index}
                  type="button"
                  className="study-reference"
                  onClick={() => study.onSource?.(source)}
                  title={sourceLabel(source)}
                >
                  <ArrowUpRight size={14} />
                  <span>{sourceLabel(source)}</span>
                </button>
              ))}
            {active === row.node && (
              <div className="study-actions">
                <button type="button" onClick={() => jump(row)}>
                  回到聊天
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  title={
                    readOnly
                      ? '助教当前为只读，请先切换为修改需确认'
                      : row.ink
                        ? '保存为可编辑的手写笔记'
                        : '另存为个人 Word 笔记'
                  }
                  onClick={() => {
                    setError('');
                    setSaving({ id: crypto.randomUUID(), entry: row });
                  }}
                >
                  <NotebookPen size={14} />
                  {row.ink ? '存入手写笔记' : '存入笔记'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {saving && !readOnly && (
        <WorkspaceSaveDialog
          kind={saving.entry.ink ? 'ink' : 'doc'}
          id={saving.id}
          scope={study.scope}
          course={study.course}
          initialName={saving.entry.info.title + ' · 练习'}
          busy={busy}
          error={error}
          onCancel={() => setSaving(undefined)}
          onSave={({ name, folder }) => void save(name, folder)}
        />
      )}
    </div>
  );
}
