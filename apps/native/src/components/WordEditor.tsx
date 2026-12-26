import { useWordPython } from './useWordPython';
import { PythonLayer } from './WordPython';
import { preparePython, savePython } from './word-python-docx';

import { WordPending, WordFirstPage } from './WordOpening';
import {
  PreparedWordFiles,
  captureWordPosition,
  restoreWordPosition,
  type WordSession,
} from './word-session';
import { WorkspaceHeaderSlot } from './WorkspaceHeaderSlot';
import { officePage, officeDocument } from './word-paste-document';
import {
  browserPasteKey,
  pairedLayout,
  pairBrowserSelection,
  layoutSelection,
  removeSelectionHints,
  type SelectionLayout,
} from './word-paste-layout';
import { activeWordLayout, macWordPaste, selectionFile } from './word-paste-package';
import { parseWordPaste, pasteModes } from './word-clipboard';
import { maxBytes, capturePaste, isNativeFragment, useFile } from './word-paste-data';
import { pasteCells } from './word-paste-cells';
import { cellEndpoints } from './word-table-selection';
import { contextSelection } from './word-context';
import { MAX_CHAT_FILE_BYTES } from '../data/chat-files';
import JSZip from 'jszip';
import { BlankDOCX, getFileObject } from 'superdoc';
import { embedWordFonts, useBundledWordFonts } from '../data/word-font-export';
import { ensureWordFonts } from '../data/word-fonts';
import { blankWordStyles } from '../data/word-defaults';
import { prepareCellMath } from './word-cell-math';
import { measureCellMath } from './word-cell-render';
import WordRibbonTip from './WordRibbonTip';
import { FileVisual } from './FileVisual';
import {
  BookOpen,
  Eye,
  Keyboard,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CloudCheck,
  Cloud,
  Minus,
  Plus,
  Printer,
  Sparkles,
} from 'lucide-react';
import { liveQuery } from 'dexie';
import { useImperativeHandle, useMemo, type Ref } from 'react';
import { archiveWordInk } from './PaperInk';
import { embedInk, unpackInk, pageMarks } from './word-docx-ink';
import { wordRoom } from '../data/word-room';
import { paperLabels, paperPages, type WordPaper } from './word-paper';
import { wordInkAnchors } from './word-ink-pages';
import type { WordBase } from '../data/word-ink-sync';
import { WordPageInk } from './WordPageInk';
import { readingKey, type Pen, type Mark } from '../data/paper-ink';
import LessonReader, { printPaper } from './LessonReader';
import { WordRevision } from './WordRevision';
import LessonDialog, { snapshot, storeLesson, type Snapshot } from './LessonDialog';
import { exportLesson, serializeBook, reconcileEdit } from '../data/teaching-paper';
import type { ActivityBook } from '../../../../lib/teaching-activity';
import { publicBook } from '../data/teaching';
import { clipboardFiles } from '../lib/clipboard-files';
import { prepareWordFile, wordWatermarkRules } from './word-relationships';
import { paintWordPictures } from './word-picture';
import { picture } from './WordInsertDialog';
import { insertionPoint, insertWordContent } from './word-insert';
import { useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { PageMetricsSnapshot } from 'superdoc/ui';
import { SuperDocEditor, type SuperDocRef, type SuperDocInstance } from '@superdoc/react';
import { Download, Save, SaveAll, LoaderCircle } from 'lucide-react';
import { accountStorageKey } from '../data/browser-runtime';
import {
  listWorkspaceFiles,
  loadWorkspaceFile,
  workspaceLocation,
  importWorkspaceFile,
  saveWorkspaceFile,
} from '../data/workspace-files';
import '@superdoc/react/style.css';
import {
  wordFilename,
  type CourseFolder,
  type HandoutFolder,
  isHandoutFolder,
} from '../lib/course-files';
import WorkspaceSaveDialog, {
  type WorkspaceEditorProps,
  type SaveTarget,
} from './WorkspaceSaveDialog';
import { gradeChoice, type WordChoice } from '../../../../lib/word-choice';
import { submitChoice } from '../data/workspace-cloud';
import { isFill, incomplete, gradeFill, type WordQuestion } from '../../../../lib/word-question';
import { checkChoiceRows } from '../data/choice-rows';
import WordRibbon from './WordRibbon';
import { alignDocumentCaret } from './word-equation-edit';
import { bindWordZoom } from './word-zoom';
import './word-editor.css';

async function newWordFile() {
  const template = await getFileObject(
    BlankDOCX,
    '未命名文档.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  const zip = await JSZip.loadAsync(await template.arrayBuffer());
  const styles = await zip.file('word/styles.xml')?.async('string');
  if (!styles) throw new Error('缺少空白文档样式');
  zip.file('word/styles.xml', blankWordStyles(styles));
  return new File(
    [await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })],
    template.name,
    { type: template.type },
  );
}

const wordUi = { comments: false } as const;
const paragraphMarksKey = 'syntara.native.word.paragraph-marks.v1';

function showParagraphMarks(key: string) {
  try {
    const value = localStorage.getItem(accountStorageKey(key));
    return value === 'true';
  } catch {
    return false;
  }
}

type Props = WorkspaceEditorProps & {
  workspaceTime?: number;
  reloadFile?: (file: File) => void;
  resident?: boolean;
  quickReturn?: boolean;
  visible?: boolean;
  session?: WordSession;
  canManageHandouts?: boolean;
  onSavedCopy?: (id: string, file: File, folder: CourseFolder, handout?: HandoutFolder) => void;
  onOpenDocx?: (file: File) => void;
  onBrowse?: () => void;
  courseTitle?: string;
  onQuote: (name: string, text: string) => boolean;
};

type AnswerProps = Pick<Props, 'name' | 'file' | 'active'> & {
  answer: {
    promptParagraphs: number;
    tools: HTMLDivElement | null;
    changed: (instance: SuperDocInstance) => void;
    save: () => void;
    draw: () => void;
  };
};

const preparedFiles = new PreparedWordFiles();

export function DocumentEditor(
  props: (Props | AnswerProps) & {
    lesson?: Snapshot;
    onLesson?: (quote?: string) => void;
    onCommit?: (reading?: Snapshot) => void;
    readAction?: Ref<() => void>;
    drawLesson?: () => void;
    readLesson?: () => void;
    pendingReviews?: number;
  },
) {
  const { file, name, active, lesson, onLesson, onCommit, readAction } = props;
  const answer = 'answer' in props ? props.answer : undefined;
  const workspace = 'answer' in props ? undefined : props;
  const { readOnly = false, dirty, syncLabel } = workspace ?? {};
  const editor = useRef<SuperDocRef>(null);
  const reading =
    readOnly && lesson && (lesson.record.templated || lesson.book.items.length)
      ? lesson
      : undefined;
  const editableInk = !!workspace && !lesson && !readOnly;
  const [blank, setBlank] = useState<File>();
  const [fontState, setFontState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    if (fontState !== 'loading') return;
    let live = true;
    void ensureWordFonts().then(
      () => {
        if (live) setFontState('ready');
      },
      () => {
        if (live) setFontState('error');
      },
    );
    return () => {
      live = false;
    };
  }, [fontState]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (file || readOnly) return;
    let live = true;
    void newWordFile().then(
      (template) => {
        if (live) setBlank(template);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [file, readOnly]);
  const [copy, setCopy] = useState<{
    source: File;
    file: File;
    marks?: Mark[];
    papers?: Record<string, WordPaper>;
  }>();
  const [originalCells] = useState(() => lesson?.book.cells);
  const source = reading?.file ?? (readOnly ? undefined : file);
  const cacheable = editableInk && !!workspace?.session;
  // A rapid switch can leave a still-opening tab in the warm slot. Resume
  // it when shown, but never tear down an editor that already mounted.
  const deferred = workspace?.visible === false && !dirty && !copy;
  useEffect(() => {
    if (!source || deferred || fontState !== 'ready') return;
    const controller = new AbortController();
    let marks: Mark[] | undefined;
    let papers: Record<string, WordPaper> | undefined;
    const cached = cacheable && preparedFiles.get(source);
    const prepared = cached
      ? Promise.resolve(cached)
      : reading
        ? exportLesson(reading, 'reading')
        : prepareWordFile(
            source,
            editableInk
              ? (xml) => {
                  const result = unpackInk(xml);
                  marks = result.marks;
                  papers = result.papers;
                  return prepareCellMath(result.xml, measureCellMath);
                }
              : (xml) => prepareCellMath(preparePython(xml, originalCells), measureCellMath),
            useBundledWordFonts,
            controller.signal,
          );
    void prepared.then(
      (file) => {
        if (controller.signal.aborted) return;
        // Embedded ink is extracted separately and must survive a remount.
        if (cacheable && !cached && !marks && !papers) preparedFiles.remember(source, file);
        setCopy({ source, file, marks, papers });
      },
      () => {
        if (!controller.signal.aborted) setCopy({ source, file: source });
      },
    );
    return () => controller.abort();
  }, [originalCells, reading, source, editableInk, fontState, cacheable, deferred]);
  const canvas = useRef<HTMLDivElement>(null);
  const version = useRef(0);
  // A paste into a new, untouched document can carry sections, headers,
  // anchored shapes and styles that cannot be represented by HTML.
  const mountKey = useRef(0);
  const [selectionDoc, setSelectionDoc] = useState<{
    layout: SelectionLayout;
    applied: boolean;
    revision: number;
  }>();
  const [supplement, setSupplement] = useState(false);
  const [browserPaste, setBrowserPaste] = useState<{
    key: string;
    plain: string;
    message: string;
    revision: number;
  }>();
  const refPicker = useRef<HTMLInputElement>(null);
  const savedVersion = useRef(0);
  const ready = useRef(false);
  const [choices, setChoices] = useState<WordQuestion[]>(() => [
    ...(lesson?.book.choices ?? []),
    ...(lesson?.book.fills ?? []),
  ]);
  const [instance, setInstance] = useState<SuperDocInstance | null>(null);
  const marksKey = answer ? paragraphMarksKey + '.answer' : paragraphMarksKey;
  const [layoutOptions] = useState(() => ({
    showFormattingMarks: !readOnly && showParagraphMarks(marksKey),
  }));
  const loaded = instance !== null;
  useEffect(() => {
    if (!instance || !active) return;
    // Document tabs stay mounted. Apply the latest view preference on return.
    instance.setShowFormattingMarks(!readOnly && showParagraphMarks(marksKey));
    if (readOnly) return;
    function remember({ showFormattingMarks }: { showFormattingMarks: boolean }) {
      try {
        localStorage.setItem(accountStorageKey(marksKey), String(showFormattingMarks));
      } catch {
        // The editor can still toggle marks when storage is unavailable.
      }
    }
    instance.on('formatting-marks-change', remember);
    return () => {
      instance.off('formatting-marks-change', remember);
    };
  }, [active, instance, readOnly, marksKey]);
  useEffect(() => {
    if (active && instance && canvas.current) return alignDocumentCaret(canvas.current, instance);
  }, [active, instance]);
  useEffect(() => {
    if (active && instance && canvas.current) return bindWordZoom(canvas.current, instance);
  }, [active, instance]);
  useEffect(() => {
    if (active && instance && canvas.current) return paintWordPictures(canvas.current, instance);
  }, [active, instance]);
  const isAnswer = !!answer;
  const promptParagraphs = answer?.promptParagraphs;
  const promptBlocks = useRef(new Set<string>());
  async function selectBody(doc: SuperDocInstance, root: HTMLElement, count: number, all: boolean) {
    const content = await doc.activeEditor?.doc?.extract({});
    if (!root.isConnected || !root.getClientRects().length) return false;
    const blocks = content?.blocks ?? [];
    const first = blocks[count];
    const last = blocks.at(-1);
    if (!first || !last) throw new Error();
    promptBlocks.current = new Set(blocks.slice(0, count).map((block) => block.nodeId));
    const start = { kind: 'text', blockId: first.nodeId, offset: 0 } as const;
    const end = all
      ? ({ kind: 'text', blockId: last.nodeId, offset: last.text.length } as const)
      : start;
    const applied = doc.ui.selection.apply({ kind: 'selection', start, end });
    if (!applied.ok) throw new Error();
    doc.focus({ restoreSelection: true, preventScroll: true });
    return true;
  }
  const firstEditable = promptParagraphs ?? (!file && !readOnly ? 0 : undefined);
  const focusedEditor = useRef<SuperDocInstance | null>(null);
  const answerEdited = useEffectEvent((doc: SuperDocInstance) => answer?.changed(doc));
  // Document changes include typing, IME commits and undo in the paginated editor.
  useEffect(() => {
    if (isAnswer && instance) return instance.ui.document.onChange(() => answerEdited(instance));
  }, [isAnswer, instance]);
  useEffect(() => {
    if (firstEditable === undefined || !active || !instance || !canvas.current) return;
    if (!isAnswer && focusedEditor.current === instance) return;
    const root = canvas.current;
    // Waiting for the first painted paragraph avoids focusing a hidden IME host.
    let done = false;
    const focus = () => {
      if (done || !root.getClientRects().length) return;
      const line = root.querySelector('.ts-para, .superdoc-fragment');
      const rect = line?.getBoundingClientRect();
      if (!rect?.height) return;
      done = true;
      if (root.querySelector('.we-surface')) return;
      if (focusedEditor.current === instance) {
        instance.focus({ restoreSelection: true, preventScroll: true });
        return;
      }
      void selectBody(instance, root, firstEditable, false)
        .then((ok) => {
          if (ok) focusedEditor.current = instance;
        })
        .catch(() => {
          if (isAnswer) setNotice('请在题目下方点击开始作答。');
        });
    };
    const stop = instance.ui.viewport.observe(focus);
    const frame = requestAnimationFrame(focus);
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  }, [firstEditable, active, instance, isAnswer]);
  const [guides, setGuides] = useState(true);
  const guideId = useId();
  const editorFile = selectionDoc?.applied
    ? selectionDoc.layout.display
    : source && copy
      ? copy.file
      : (file ?? blank);
  const watermarkRules = useRef<HTMLStyleElement>(null);
  useEffect(() => {
    // A prepared DOCX may be the same File on reopen. Wait for the
    // canvas to mount even when the file reference never changes.
    if (fontState !== 'ready' || (source && copy?.source !== source)) return;
    const sheet = watermarkRules.current;
    if (!sheet || !editorFile) return;
    let live = true;
    void wordWatermarkRules(editorFile, guideId)
      .then((css) => {
        if (live) sheet.textContent = css;
      })
      .catch(() => {
        /* An unsupported header should not block the editor. */
      });
    return () => {
      live = false;
      sheet.textContent = '';
    };
  }, [editorFile, guideId, fontState, source, copy]);
  const guideRules = useRef<HTMLStyleElement>(null);
  useEffect(() => {
    const sheet = guideRules.current;
    const metrics = instance?.activeEditor?.pageMetrics;
    if (!sheet || !metrics || !guides || !active) return;
    // The renderer replaces page elements even when geometry is unchanged.
    // Keep rules on the editor and use unzoomed margins in each page's local coordinates.
    const selector = `[data-word-guides="${guideId}"] .superdoc-page`;
    function update({ pages }: PageMetricsSnapshot) {
      if (!sheet) return;
      let common = '';
      let rules = '';
      for (const { pageIndex, base } of pages) {
        const margins = `--wr-left:${base.marginLeftPx}px;--wr-right:${base.marginRightPx}px;--wr-top:${base.marginTopPx}px;--wr-bottom:${base.marginBottomPx}px`;
        if (!common) {
          common = margins;
          rules = `${selector}{${common}}`;
        } else if (margins !== common) {
          rules += `${selector}[data-page-index="${pageIndex}"]{${margins}}`;
        }
      }
      if (sheet.textContent !== rules) sheet.textContent = rules;
    }
    update(metrics.getSnapshot());
    return metrics.subscribe(update);
  }, [active, guideId, guides, instance]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [tool, pen] = useState<Pen>();
  const inkSnapshot = useRef<{ ready: boolean; marks: Mark[] } | null>(null);
  // Keep the source scope for legacy scratch sheets. Saving only advances
  // the history pointer, so the current pen/page undo stack stays alive.
  const [inkHistory, setInkHistory] = useState<string>();
  const inkVersion = file?.lastModified;
  const [savedTime, setSavedTime] = useState(inkVersion);
  const [savedInk, setSavedInk] = useState<Pick<WordBase, 'embedded' | 'anchors'>>();
  const liveWorkspace =
    editableInk && !workspace?.newHandout && syncLabel ? workspace?.wordScope : undefined;
  const liveId = workspace?.id;
  // Pin the editor and worker to the opened file. Changing a save stamp must
  // not remount SuperDoc, discard the caret or interrupt an IME composition.
  const [offline, setOffline] = useState(false);
  const [bodyStatus, setBodyStatus] = useState('');
  const [initialRoom] = useState(() =>
    wordRoom(
      editableInk && !workspace?.newHandout ? workspace?.wordScope : undefined,
      liveId,
      inkVersion,
    ),
  );
  const room = offline || selectionDoc ? undefined : initialRoom;
  const documentSource = useMemo(
    () =>
      room && editorFile ? { data: editorFile, collaboration: room.collaboration } : editorFile,
    [room, editorFile],
  );
  const wordBase = useMemo<WordBase | undefined>(
    () =>
      liveWorkspace && liveId && savedTime !== undefined
        ? {
            workspace: liveWorkspace,
            id: liveId,
            version: savedTime,
            embedded: savedInk?.embedded ?? copy?.marks,
            anchors: savedInk?.anchors,
            body: room?.send,
          }
        : undefined,
    [liveWorkspace, liveId, savedTime, savedInk, copy?.marks, room],
  );
  const workspaceTime = workspace?.workspaceTime;
  const outdated =
    editableInk &&
    !workspace?.newHandout &&
    workspaceTime !== undefined &&
    savedTime !== undefined &&
    savedTime !== workspaceTime;
  async function reloadWord() {
    if (!workspace?.reloadFile || !outdated || dirty || busy || tool) return;
    const before = version.current;
    setBusy(true);
    try {
      const next = await loadWorkspaceFile(workspace.wordScope, workspace.id, workspaceTime);
      if (!editor.current || before !== version.current) return;
      workspace.reloadFile(next);
    } catch {
      setNotice('读取新版失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }
  const [insertedPages, setInsertedPages] = useState<Record<string, WordPaper>>({});
  const remoteChange = useEffectEvent(() => changed());
  const remoteWhileWriting = useEffectEvent(() => {
    if (tool) changed();
  });
  useEffect(() => {
    if (!room) return;
    return room.listen(({ data }) => {
      if (data.status !== undefined) setBodyStatus(data.status);
      if (data.pages) {
        const entries = Object.entries(data.pages as Record<string, WordPaper>).filter(
          ([key, paper]) =>
            /^word-added:[a-zA-Z0-9_-]{1,128}$/.test(key) && Object.hasOwn(paperLabels, paper),
        );
        if (entries.length)
          setInsertedPages((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
      }
      if (data.restored) remoteChange();
    });
  }, [room]);
  useEffect(() => {
    if (!room || !instance) return;
    room.send({ ready: true });
    return instance.ui.document.onChange((change) => {
      if (change.cause === 'remote') remoteWhileWriting();
    });
  }, [room, instance]);
  const visible = workspace?.visible !== false && !outdated;
  useEffect(() => {
    if (room && instance && savedTime !== undefined) room.send({ version: savedTime, visible });
  }, [room, instance, savedTime, visible]);
  const papers = { ...copy?.papers, ...insertedPages };
  const insertedIds = Object.keys(insertedPages).map((key) => key.slice('word-added:'.length));
  const inkStorage =
    workspace && inkVersion
      ? readingKey(workspace.wordScope, workspace.id, inkVersion, 'teacher')
      : undefined;
  const [turningPage, setTurningPage] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [saveError, setSaveError] = useState('');
  const label = name.replace(/\.docx$/i, '');
  const filename = wordFilename(label);

  function draw(enabled: boolean) {
    if (!enabled) {
      pen(undefined);
      return;
    }
    if (!loaded || busy || choosing) return;
    if (answer) return answer.draw();
    if (lesson) return props.drawLesson?.();
    setNotice('');
    pen('pen');
  }

  const docxInput = useRef<HTMLInputElement>(null);
  const pasting = useRef(false);
  const [layingOutPaste, setLayingOutPaste] = useState(false);
  const pasteChange = useRef(false);
  function openFile(files: File[], completingPaste = false) {
    if (!workspace?.onOpenDocx || readOnly || !active || busy || tool)
      return setNotice('请在可编辑的工作空间文档中打开文件。');
    if (files.length !== 1 || !/[.]docx$/i.test(files[0].name))
      return setNotice('请每次打开一份 .docx 文件。');
    if (!files[0].size || files[0].size > MAX_CHAT_FILE_BYTES)
      return setNotice('请选择非空且不超过 10 MB 的 Word 文档。');
    if (browserPaste && browserPaste.revision === version.current && completingPaste) {
      void supplementFrom(files[0]);
      return;
    }
    workspace.onOpenDocx(files[0]);
  }
  const [saveAs, setSaveAs] = useState(false);
  const locating = useRef(false);
  const session = workspace?.session;
  const composing = useRef(false);
  const lastView = useRef<WordSession['position']>(undefined);
  useEffect(() => {
    const host = canvas.current?.querySelector<HTMLElement>('.superdoc__sub-document');
    if (!instance || !host || !session) return;
    let timer: number;
    const record = () => {
      if (host.clientHeight) lastView.current = captureWordPosition(host, instance);
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = window.setTimeout(record, 100);
    };
    host.addEventListener('scroll', schedule);
    return () => {
      clearTimeout(timer);
      host.removeEventListener('scroll', schedule);
    };
  }, [instance, session]);
  useEffect(() => {
    if (!session || !instance || !canvas.current || !session.position) return;
    const position = session.position;
    session.position = undefined;
    return restoreWordPosition(canvas.current, instance, position);
  }, [instance, session]);
  useEffect(() => {
    if (!session) return;
    session.capture = () => {
      const root = canvas.current;
      if (
        dirty ||
        composing.current ||
        busy ||
        choosing ||
        tool ||
        layingOutPaste ||
        pasting.current ||
        locating.current ||
        turningPage ||
        root?.closest('.word-pane')?.querySelector('.we-mode,dialog[open]')
      )
        return null;
      const host = root?.querySelector<HTMLElement>('.superdoc__sub-document');
      if (host && instance && !host.clientHeight && lastView.current) {
        return {
          ...lastView.current,
          selection: captureWordPosition(host, instance).selection ?? lastView.current.selection,
        };
      }
      return host && instance
        ? captureWordPosition(host, instance)
        : (session.position ?? { top: 0, left: 0, fraction: 0 });
    };
    return () => {
      session.capture = undefined;
    };
  }, [session, dirty, busy, choosing, tool, layingOutPaste, turningPage, instance]);
  async function saveInPlace() {
    if (!workspace || readOnly || !loaded || busy || locating.current) return;
    if (outdated && workspace.onSavedCopy) return chooseFolder(true);
    locating.current = true;
    try {
      const location = await workspaceLocation(workspace.wordScope, workspace.id);
      if (!editor.current) return;
      if (!location) return chooseFolder();
      await save({ name: filename, folder: location.folder });
    } catch {
      setNotice('无法读取保存位置，请重试。');
    } finally {
      locating.current = false;
    }
  }
  function chooseFolder(copy = false) {
    setSaveAs(copy);
    if (!loaded || busy) return;
    setNotice('');
    setSaveError('');
    setChoosing(true);
  }

  const notebook = useWordPython(readOnly ? undefined : lesson?.book.cells, {
    questions: choices,
    instance,
    changed,
    notice: setNotice,
  });
  function changed() {
    if (!ready.current) return;
    // SuperDoc emits updates per block. Notify the workspace once for one
    // insertion, while still invalidating pending saves on every edit.
    version.current++;
    if (pasteChange.current && pasting.current) return;
    pasteChange.current = pasting.current;
    setBrowserPaste(undefined);
    setSupplement(false);
    setSelectionDoc((old) => (old?.applied ? old : undefined));
    if (answer && instance) answer.changed(instance);
    if (workspace && !dirty) workspace.onDirty(workspace.id, true);
    setNotice('');
  }

  function pasteHistory(action: 'undo' | 'redo') {
    if (
      !selectionDoc ||
      !instance ||
      busy ||
      !active ||
      !!inkSnapshot.current?.marks.length ||
      selectionDoc.applied !== (action === 'undo')
    )
      return;
    const snapshot = selectionDoc;
    const doc = instance.activeEditor?.doc;
    if (!doc) return;
    const revision = version.current;
    void Promise.resolve(doc.history.get())
      .then((history) => {
        if (revision !== version.current || instance !== editor.current?.getInstance()) return;
        if (history.undoDepth || (action === 'redo' && history.redoDepth)) {
          if (action === 'undo') void doc.history.undo();
          else void doc.history.redo();
          return;
        }
        mountSelection(snapshot.layout, !snapshot.applied);
      })
      .catch(() => setNotice('无法恢复粘贴，请稍后再试。'));
  }
  function mountSelection(layout: SelectionLayout, applied: boolean) {
    changed();
    mountKey.current++;
    ready.current = false;
    setInstance(null);
    setSelectionDoc({ layout, applied, revision: version.current });
    setSupplement(applied && layout.incomplete);
  }
  async function supplementFrom(reference: File) {
    const revision = browserPaste?.revision ?? selectionDoc?.revision;
    if (
      !workspace ||
      !instance ||
      busy ||
      !active ||
      version.current !== revision ||
      inkSnapshot.current?.marks.length
    )
      return;
    setNotice('');
    setBusy(true);
    try {
      if (reference.size > MAX_CHAT_FILE_BYTES || !/\.docx$/i.test(reference.name)) throw Error();
      const layout = browserPaste
        ? await pairBrowserSelection(
            await prepareWordFile(
              reference,
              (xml) => prepareCellMath(xml, measureCellMath),
              useBundledWordFonts,
            ),
            workspace.wordScope,
            browserPaste,
          )
        : selectionDoc?.applied
          ? await layoutSelection(selectionDoc.layout.original, workspace.wordScope, reference)
          : undefined;
      if (
        !layout ||
        version.current !== revision ||
        editor.current?.getInstance() !== instance ||
        inkSnapshot.current?.marks.length
      )
        return;
      mountSelection(layout, true);
    } catch {
      setNotice('原稿与复制的完整正文不匹配，文档未更改。');
    } finally {
      setBusy(false);
    }
  }

  // Switching modes must use the same export and anchor validation as an
  // ordinary save. Never open a stale reader if the transaction fails.
  useImperativeHandle(readAction, () => () => {
    if (busy || choosing) return;
    if (canvas.current?.closest('.word-pane')?.querySelector('.we-mode')) {
      setNotice('请先在公式选项里完成或取消公式，再切换到阅读');
      return;
    }
    if (dirty || version.current !== savedVersion.current) {
      void save({ name: filename, folder: '讲义' }, true);
    } else if (lesson) {
      onCommit?.(lesson);
    }
  });

  async function save(destination?: SaveTarget, readAfter = false) {
    const instance = editor.current?.getInstance();
    if (!instance || busy || !loaded) return;
    const current = version.current;
    setBusy(true);
    setNotice('');
    try {
      const metrics = instance.activeEditor?.pageMetrics;
      const currentInk = inkSnapshot.current?.ready ? inkSnapshot.current.marks : null;
      if (editableInk && !currentInk) throw new Error('正在读取笔迹，请稍后再试。');
      const hasLayers = currentInk?.length || Object.keys(papers).length;
      if (hasLayers && !metrics?.getSnapshot().pages.length)
        throw new Error('正在分页，请稍后再试。');
      const anchors = hasLayers && metrics ? wordInkAnchors(metrics, insertedIds) : [];
      const strokes = pageMarks(currentInk ?? [], anchors);
      const exported =
        selectionDoc?.applied && selectionDoc.revision === current
          ? selectionDoc.layout.original
          : await instance.export({
              triggerDownload: false,
              commentsType: 'external',
              isFinalDoc: false,
            });
      if (!exported?.size) throw new Error();
      const clean =
        selectionDoc?.applied && selectionDoc.revision !== current
          ? await removeSelectionHints(exported, selectionDoc.layout.hints)
          : exported;
      const blob = await embedInk(clean, instance, strokes, paperPages(anchors, papers));
      if (!destination) {
        const download = notebook.cells.length
          ? (await savePython(new File([blob], filename), notebook.cells, choices)).file
          : blob;
        const url = URL.createObjectURL(await embedWordFonts(download));
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        setNotice('已请求下载，请检查下载列表');
      } else {
        if (!workspace) return;
        const { id, wordScope, onRename, onSaved, onDirty } = workspace;
        const { name, folder } = destination;
        const { handout, copy: saveCopy } = destination;
        if (readOnly || (folder === '讲义' && !workspace.canManageHandouts))
          throw Error('没有保存讲义的权限。');
        if (handout && (!isHandoutFolder(handout) || folder !== '讲义'))
          throw Error('无效的讲义位置。');
        const checked = lesson?.book.items.length
          ? await reconcileEdit(lesson, new File([blob], name, { type: lesson.file.type }))
          : undefined;
        const book: ActivityBook = {
          ...(checked?.book ?? lesson?.book ?? { version: 1 as const, items: [] }),
          cells: notebook.cells.length ? notebook.cells : undefined,
          choices: undefined,
          fills: undefined,
        };
        let content: Blob = checked?.file || blob;
        if (book.cells) {
          if (folder !== '讲义') throw Error('代码块请保存到讲义文件夹。');
          if (notebook.busy) throw Error('请等待代码运行结束再保存。');
          const saved = await savePython(
            new File([content], name, { type: content.type }),
            book.cells,
            choices,
          );
          book.cells = saved.cells;
          content = saved.file;
        }
        if (choices.length) {
          if (folder !== '讲义') throw Error('互动题请保存到讲义文件夹。');
          const kept = await checkChoiceRows(
            new File([content], name),
            choices,
            new Set(book.cells?.map((c) => c.id)),
          );
          const singles = kept.filter((q): q is WordChoice => !isFill(q));
          const fills = kept.filter(isFill);
          book.choices = singles.length ? singles : undefined;
          book.fills = fills.length ? fills : undefined;
          if (handout && handout !== '草稿') {
            if (kept.some(incomplete)) throw Error('请设置每题的正确答案，或先保存到草稿。');
            if (book.items.length || book.report) throw Error('含其他互动的讲义请先保存到草稿。');
          }
        }
        const activities = serializeBook(book);
        const switchFile = saveCopy || !!handout !== !!workspace.newHandout;
        if (handout || switchFile) {
          if (switchFile && !workspace.onSavedCopy) throw Error('当前工作空间不支持另存为。');

          if (handout && content.size > MAX_CHAT_FILE_BYTES)
            throw Error('讲义大小不能超过 10 MB，请缩小图片后重试。');
          if (current !== version.current) throw Error('内容已变化，请重新保存。');
          const nextId = switchFile ? (handout ? 'handout:' : '') + crypto.randomUUID() : id;
          let saved = new File([content], name, {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          });
          if (handout) {
            await importWorkspaceFile(wordScope, saved, '讲义', 'doc', [], {
              canManage: !!workspace.canManageHandouts,
              destination: handout,
              newDocumentId: nextId,
              activities,
              templated: lesson?.record.templated,
            });
          } else {
            const time = await saveWorkspaceFile(wordScope, nextId, name, saved, folder, 'doc');
            saved = new File([saved], name, { type: saved.type, lastModified: time });
          }
          setChoosing(false);
          if (current !== version.current) {
            setNotice('已保存副本，当前文档仍有新修改。');
            return;
          }
          if (switchFile) workspace.onSavedCopy?.(nextId, saved, folder, handout);
          else {
            onRename(id, name);
            onDirty(id, false);
            onSaved(folder, handout);
          }
          return;
        }
        // A peer can finish a stroke while SuperDoc is exporting. Don't
        // advance the document version with a stale overlay.
        if (room && current !== version.current) throw Error('正文已更新，请重新保存。');
        if (wordBase && currentInk !== inkSnapshot.current?.marks)
          throw Error('笔迹已更新，请重新保存。');
        const savedAt = await saveWorkspaceFile(
          wordScope,
          id,
          name,
          content,
          folder,
          'doc',
          lesson
            ? {
                expected: lesson.record.savedAt,
                activities,
              }
            : undefined,
          editableInk && workspaceTime !== undefined ? savedTime : undefined,
        );
        if (!editor.current) return;
        if (editableInk) {
          setSavedInk({ embedded: strokes, anchors });
          setSavedTime(savedAt);
        }
        let inkCopyFailed = false;
        if (editableInk) {
          const scope = readingKey(wordScope, id, savedAt, 'teacher');
          await archiveWordInk(scope, name, strokes).catch(() => {
            inkCopyFailed = true;
          });
          setInkHistory(scope);
        }
        const unchanged = current === version.current;
        if (unchanged) {
          savedVersion.current = current;
          // Retain the exact committed bytes without replacing a live editor's input.
          if (session && !lesson)
            session.saved = new File([content], name, {
              type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              lastModified: savedAt,
            });
        }
        if (readAfter && unchanged && lesson) {
          const file = new File([content], name, { type: lesson.file.type });
          onRename(id, name);
          onDirty(id, false);
          onCommit?.({
            file,
            book,
            record: { ...lesson.record, savedAt, activities, name },
          });
          return;
        }
        onCommit?.();
        onRename(id, name);
        setNotice(
          inkCopyFailed
            ? '笔迹已写入 Word，本机笔记历史未能更新。'
            : unchanged
              ? strokes.length
                ? '正文和笔迹已保存到 Word'
                : '已保存到工作空间'
              : '已保存，仍有新的修改未保存',
        );
        onSaved(folder);
        setChoosing(false);
        if (unchanged) onDirty(id, false);
      }
    } catch (e) {
      if (readAfter)
        setNotice(e instanceof Error && e.message ? e.message : '保存失败，已保留编辑内容。');
      else if (destination && choosing)
        setSaveError(e instanceof Error && e.message ? e.message : '本机保存失败，请重试。');
      else
        setNotice(
          e instanceof Error && e.message
            ? e.message
            : destination
              ? '保存失败，请重试。'
              : '导出失败，请重试。',
        );
    } finally {
      setBusy(false);
    }
  }
  function keyDown(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229 ||
      event.altKey ||
      (event.target as Element).closest('dialog, [role="search"]')
    )
      return;
    if (
      selectionDoc &&
      instance &&
      (event.metaKey || event.ctrlKey) &&
      (event.target as Element).closest('[data-v2-ime-host]') &&
      !inkSnapshot.current?.marks.length
    ) {
      const k = event.key.toLowerCase();
      const undo = k === 'z' && !event.shiftKey;
      if ((undo || k === 'y' || k === 'z') && selectionDoc.applied === undo) {
        event.preventDefault();
        event.stopPropagation();
        pasteHistory(undo ? 'undo' : 'redo');
        return;
      }
    }
    if (
      active &&
      instance &&
      promptParagraphs &&
      canvas.current &&
      (event.metaKey || event.ctrlKey) &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'a' &&
      (event.target as Element).closest('.superdoc-wrapper') &&
      !event.currentTarget.querySelector('.we-mode')
    ) {
      event.preventDefault();
      event.stopPropagation();
      void selectBody(instance, canvas.current, promptParagraphs, true).catch(() =>
        setNotice('请在正文中选择作答内容。'),
      );
      return;
    }
    if (
      event.currentTarget.querySelector('.we-mode') &&
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 's'
    ) {
      event.preventDefault();
      setNotice('请先在公式选项里完成或取消公式，再保存文档');
      return;
    }
    if (active && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      event.stopPropagation();
      if (answer) answer.save();
      else if (event.shiftKey) chooseFolder(true);
      else void saveInPlace();
    }
  }
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  if (fontState === 'error')
    return (
      <p role="alert">
        文档字体加载失败。
        <button type="button" onClick={() => setFontState('loading')}>
          重新加载
        </button>
      </p>
    );
  // Mount the ribbon immediately so file preparation never collapses the shared header.
  const preparing =
    fontState !== 'ready' || (!file && !readOnly && !blank) || (source && copy?.source !== source);
  if (failed)
    return (
      <p role="alert">无法打开这份 Word 文档。请检查文件是否损坏或加密，再用 .docx 格式重试。</p>
    );
  return (
    <section
      className="word-pane"
      aria-label={answer ? 'Word 作答' : 'Word 文档'}
      inert={turningPage || (busy && !choosing)}
      data-writing={tool}
      onKeyDownCapture={
        readOnly
          ? undefined
          : tool
            ? (e) => {
                if (
                  (e.ctrlKey || e.metaKey) &&
                  e.key.toLowerCase() === 's' &&
                  !(e.target as Element).closest('dialog')
                ) {
                  e.preventDefault();
                  if (e.shiftKey) chooseFolder(true);
                  else void saveInPlace();
                }
              }
            : keyDown
      }
    >
      {readOnly ? (
        <div className="word-actions">
          <span>讲义 · 只读</span>
          <button type="button" disabled={!loaded || busy} onClick={() => void save()}>
            导出
          </button>
          {active && <WorkspaceHeaderSlot />}
        </div>
      ) : (
        <WordRibbon
          notebook={
            workspace?.canManageHandouts && (lesson || workspace.newHandout) ? notebook : undefined
          }
          choiceEditor={
            workspace?.canManageHandouts && (lesson || workspace.newHandout)
              ? {
                  rows: choices,
                  set: (next) => {
                    setChoices(next);
                    changed();
                  },
                }
              : undefined
          }
          viewActions={active && <WorkspaceHeaderSlot />}
          canvas={canvas}
          headerHost={answer?.tools}
          guides={guides}
          onGuides={setGuides}
          promptBlocks={answer ? promptBlocks : undefined}
          instance={active && !tool ? instance : null}
          writing={!!tool}
          pasteHistory={
            selectionDoc && !inkSnapshot.current?.marks.length
              ? { action: selectionDoc.applied ? 'undo' : 'redo', run: pasteHistory }
              : undefined
          }
          chooseDocx={workspace?.onOpenDocx ? () => docxInput.current?.click() : undefined}
          onDraw={draw}
          drawing={
            editableInk &&
            instance && (
              <WordPageInk
                snapshot={inkSnapshot}
                liveBase={wordBase}
                visible={workspace?.visible !== false && !outdated}
                initial={copy?.marks}
                dirty={!!dirty}
                syncLabel={outdated ? '文档已更新' : syncLabel}
                save={() => void saveInPlace()}
                changed={changed}
                canvas={canvas}
                active={active}
                title={filename}
                storage={inkStorage}
                historyScope={inkHistory ?? inkStorage}
                instance={instance}
                inserted={insertedIds}
                papers={papers}
                onPage={(id, paper) => {
                  const anchor = 'word-added:' + id;
                  room?.send({ page: anchor, paper });
                  setInsertedPages((prev) => ({ ...prev, [anchor]: prev[anchor] ?? paper }));
                  changed();
                }}
                lock={setTurningPage}
                notice={setNotice}
                mode={tool}
                pen={pen}
              />
            )
          }
          notice={setNotice}
          changed={changed}
          lesson={
            onLesson && (
              <button
                type="button"
                disabled={!loaded || busy}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const selection = instance?.ui.selection.getSnapshot();
                  onLesson(
                    selection?.status === 'ready' && !selection.empty
                      ? selection.quotedText.trim()
                      : undefined,
                  );
                }}
              >
                AI 改写
              </button>
            )
          }
          actions={
            onLesson && (
              <WordRibbonTip
                label={
                  props.pendingReviews ? `讲义助手 · ${props.pendingReviews} 项待审核` : '讲义助手'
                }
              >
                <button
                  type="button"
                  aria-label="讲义助手"
                  disabled={!loaded || busy}
                  onClick={() => onLesson()}
                >
                  <Sparkles />
                  <span>讲义助手</span>
                  {props.pendingReviews || null}
                </button>
              </WordRibbonTip>
            )
          }
          renderSave={
            workspace &&
            ((compact) => (
              <WordRibbonTip
                label={['保存到工作空间 (⌘/Ctrl S)', dirty ? '有未保存的修改' : syncLabel]
                  .filter(Boolean)
                  .join(' · ')}
              >
                <button
                  type="button"
                  aria-label="保存到工作空间"
                  disabled={!loaded || busy}
                  onClick={() => void saveInPlace()}
                >
                  {busy ? <LoaderCircle /> : <Save />}
                  {!compact && <span>保存</span>}
                </button>
              </WordRibbonTip>
            ))
          }
          fileActions={
            workspace && (
              <>
                {workspace.onSavedCopy && (
                  <WordRibbonTip label="另存为 (⇧⌘/Ctrl Shift S)">
                    <button
                      type="button"
                      aria-label="另存为"
                      aria-haspopup="dialog"
                      disabled={!loaded || busy}
                      onClick={() => chooseFolder(true)}
                    >
                      <SaveAll />
                      <span>另存为</span>
                    </button>
                  </WordRibbonTip>
                )}
                {props.readLesson && (
                  <WordRibbonTip label={dirty ? '保存草稿并阅读' : '阅读和手写批注'}>
                    <button
                      type="button"
                      aria-label="阅读"
                      disabled={!loaded || busy}
                      onClick={props.readLesson}
                    >
                      <BookOpen />
                      <span>阅读</span>
                    </button>
                  </WordRibbonTip>
                )}
              </>
            )
          }
        />
      )}
      {!!notebook.cells.length && <PythonLayer book={notebook} canvas={canvas} />}
      <div
        className="word-canvas"
        data-answer={isAnswer || undefined}
        data-word-document={guideId}
        data-word-guides={guides ? guideId : undefined}
        data-lesson-reading={!!reading || undefined}
        ref={canvas}
        onDragOverCapture={(e) => {
          if (
            !workspace?.onOpenDocx ||
            readOnly ||
            !active ||
            tool ||
            !e.dataTransfer.types.includes('Files')
          )
            return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDropCapture={(e) => {
          const files = Array.from(e.dataTransfer.files);
          if (!files.some((f) => /[.]docx$/i.test(f.name))) return;
          e.preventDefault();
          e.stopPropagation();
          openFile(files, true);
        }}
        onCompositionStartCapture={() => {
          composing.current = true;
        }}
        onCompositionEndCapture={() => {
          composing.current = false;
        }}
        onPasteCapture={(event) => {
          if (
            event.defaultPrevented ||
            readOnly ||
            tool ||
            !active ||
            !instance ||
            !canvas.current ||
            (event.target as Element).closest(
              'input,textarea:not([data-v2-ime-host]),dialog,math-field,[role="dialog"]',
            )
          )
            return;
          const data = event.clipboardData;
          const mode = pasteModes.get(event.nativeEvent) ?? 'source';
          const files = clipboardFiles(data);
          const attachment = files.find((f) => /[.]docx$/i.test(f.name));
          const range = cellEndpoints(instance);
          const blankTarget =
            mode === 'source' &&
            !range &&
            !!workspace &&
            !lesson &&
            !file &&
            !!blank &&
            ((!version.current && !dirty) || selectionDoc?.applied === false) &&
            !busy &&
            !inkSnapshot.current?.marks.length;
          if (attachment && !(blankTarget && files.length === 1)) {
            event.preventDefault();
            event.stopPropagation();
            return openFile(files, true);
          }
          if (mode === 'plain' || (mode === 'source' && isNativeFragment(data.types) && !range))
            return;
          const images = files.filter((f) => f.type.startsWith('image/'));
          const source = capturePaste(data, images);
          // Only user-initiated pastes may reuse a previously selected local file.
          const userPaste = event.nativeEvent.isTrusted || pasteModes.has(event.nativeEvent);
          const canUsePackage =
            blankTarget &&
            (!!attachment ||
              (userPaste &&
                !!source.text &&
                !!(source.html || source.rtf || images.length) &&
                macWordPaste()));
          if (!source.html && !images.length && mode !== 'picture' && !canUsePackage) {
            // Text and TSV keep their normal editor/rectangular range handlers.
            if (range && source.rtf && /\\(?:pict|mmath|object)\b/i.test(source.rtf)) {
              event.preventDefault();
              event.stopPropagation();
              setNotice(useFile);
            }
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          if (pasting.current) return setNotice('正在粘贴，请稍候。');
          if (mode === 'picture' && images.length !== 1)
            return setNotice('剪贴板中没有单独的图片，请从 Word 复制为图片。');
          const root = canvas.current;
          const doc = instance.activeEditor?.doc;
          const selection = instance.ui.selection.getSnapshot();
          const target = selection.selectionTarget;
          const guard = answer ? promptBlocks.current : undefined;
          if (
            !doc ||
            (!range &&
              (selection.status !== 'ready' ||
                !target ||
                !insertionPoint(target) ||
                contextSelection(undefined, target, false, guard).locked)) ||
            (range && (guard?.has(range.start.blockId) || guard?.has(range.end.blockId)))
          )
            return setNotice('请先在可编辑的正文中点击粘贴位置。');
          const revision = version.current;
          const unchanged = () =>
            editor.current?.getInstance() === instance &&
            root.isConnected &&
            root.getClientRects().length > 0 &&
            !root.closest('[inert],[data-writing]') &&
            revision === version.current &&
            JSON.stringify(target) ===
              JSON.stringify(instance.ui.selection.getSnapshot().selectionTarget) &&
            JSON.stringify(range) === JSON.stringify(cellEndpoints(instance));
          setBrowserPaste(undefined);
          setNotice('');
          pasting.current = true;
          void (async () => {
            if (canUsePackage && target?.start.kind === 'text' && target.start.offset === 0) {
              const selected = await selectionFile(source.text, attachment).catch(() => undefined);
              if (selected) {
                const { blocks } = await doc.extract({});
                if (
                  blocks.length === 1 &&
                  blocks[0].nodeId === target.start.blockId &&
                  !blocks[0].text &&
                  !blocks[0].tableContext
                ) {
                  const prepared = await prepareWordFile(
                    selected,
                    (xml) => prepareCellMath(xml, measureCellMath),
                    useBundledWordFonts,
                  );
                  const layout = attachment
                    ? { original: selected, display: prepared, hints: new Map(), incomplete: false }
                    : await layoutSelection(
                        prepared,
                        userPaste ? workspace.wordScope : '',
                        undefined,
                        userPaste && macWordPaste()
                          ? () => activeWordLayout(selected, source.text)
                          : undefined,
                      );
                  if (!unchanged() || inkSnapshot.current?.marks.length)
                    return setNotice('选区已变化，请重新粘贴。');
                  mountSelection(layout, true);
                  return;
                }
              }
              if (attachment) return setNotice(useFile);
              if (!source.html && !images.length && source.text) {
                if (!unchanged()) return setNotice('选区已变化，请重新粘贴。');
                const result = await doc.clipboard.insert(
                  {
                    target,
                    payload: { items: [{ kind: 'string', type: 'text/plain', data: source.text }] },
                  },
                  { changeMode: 'direct' },
                );
                if (!result.success) throw Error(useFile);
                return;
              }
            }
            let request: { key: string; plain: string } | undefined;
            if (
              blankTarget &&
              target?.start.kind === 'text' &&
              target.start.offset === 0 &&
              source.text.trim() &&
              source.text.length <= maxBytes &&
              source.html.length <= maxBytes &&
              /<v:(?:textbox|imagedata)\b|<img\b/i.test(source.html)
            ) {
              const { blocks } = await doc.extract({});
              if (
                blocks.length === 1 &&
                blocks[0].nodeId === target.start.blockId &&
                !blocks[0].text &&
                !blocks[0].tableContext
              ) {
                const key = await browserPasteKey(source.html, source.text);
                if (!unchanged() || inkSnapshot.current?.marks.length)
                  return setNotice('选区已变化，请重新粘贴。');
                const paired = userPaste && pairedLayout(workspace.wordScope, key);
                if (paired) return mountSelection(paired, true);
                request = { key, plain: source.text };
              }
            }
            if (
              mode === 'picture' ||
              (!source.html && !source.text.trim() && images.length === 1 && !range)
            ) {
              if (range || !target) return setNotice('请先在单元格内放置图片插入点。');
              const item = await picture(images[0]);
              if (!unchanged()) return setNotice('选区已变化，请重新粘贴。');
              await insertWordContent(instance, target, item, root);
              return;
            }
            if (!source.html) {
              if (source.text.trim() || !images.length) return setNotice(useFile);
              source.html = images.map(() => '<p><img></p>').join('');
            }
            const page =
              blankTarget &&
              blank &&
              target?.start.kind === 'text' &&
              target.start.offset === 0 &&
              source.html.length <= maxBytes &&
              /urn:schemas-microsoft-com|mso-style-name/i.test(source.html) &&
              (source.html.match(/<p\b/gi)?.length ?? 0) >= 3
                ? officePage(source.html)
                : undefined;
            const pasted = await parseWordPaste(doc, source, !!page).catch((error) => {
              if (!request || !unchanged()) throw error;
              setBrowserPaste({ ...request, revision, message: '这次粘贴的格式无法完整读取' });
            });
            if (!pasted) return;
            const { fragment, missingImages, boxes } = pasted;
            if (fragment.blocks.length > 30) {
              setLayingOutPaste(true);
              // Allow the browser to paint the status before synchronous table layout.
              await new Promise<void>((resolve) =>
                requestAnimationFrame(() => setTimeout(resolve, 0)),
              );
            }
            if (!unchanged()) return setNotice('选区已变化，请重新粘贴。');
            if (page && blank && fragment.blocks.length > 1) {
              const { blocks } = await doc.extract({});
              if (
                blocks.length === 1 &&
                !blocks[0].text &&
                !blocks[0].tableContext &&
                target?.start.kind === 'text' &&
                blocks[0].nodeId === target.start.blockId
              ) {
                const assembled = await officeDocument(
                  blank,
                  page,
                  fragment,
                  pasted.backgrounds,
                ).catch(() => undefined);
                if (assembled) {
                  const display = await prepareWordFile(
                    assembled,
                    (xml) => prepareCellMath(xml, measureCellMath),
                    useBundledWordFonts,
                  );
                  if (!unchanged() || inkSnapshot.current?.marks.length)
                    return setNotice('选区已变化，请重新粘贴。');
                  mountSelection(
                    { original: display, display, hints: new Map(), incomplete: false },
                    true,
                  );
                  if (missingImages || boxes) {
                    const message = [
                      missingImages && missingImages + ' 张图片未随复制传入',
                      boxes && '文本框已转为正文',
                    ]
                      .filter(Boolean)
                      .join('，');
                    if (request && missingImages)
                      setBrowserPaste({ ...request, revision: version.current, message });
                    else setNotice(message);
                  }
                  return;
                }
              }
            }
            if (range)
              await pasteCells(instance, root, fragment, mode === 'merge', guard, unchanged);
            else {
              if (!target) throw Error(useFile);
              const result = await doc.clipboard.insert(
                {
                  target,
                  fragment,
                  formattingMode: mode === 'merge' ? 'match-destination' : 'preserve-source',
                },
                { changeMode: 'direct' },
              );
              if (!result.success) throw Error(useFile);
            }
            if (missingImages || boxes) {
              const message = [
                missingImages && missingImages + ' 张图片未随复制传入',
                boxes && '文本框已转为正文',
              ]
                .filter(Boolean)
                .join('，');
              if (request && !inkSnapshot.current?.marks.length)
                setBrowserPaste({ ...request, revision: version.current, message });
              else setNotice(message);
            }
          })()
            .catch((error) =>
              setNotice(
                error instanceof Error && error.message.startsWith('请选中')
                  ? error.message
                  : useFile,
              ),
            )
            .finally(() => {
              pasting.current = false;
              pasteChange.current = false;
              setLayingOutPaste(false);
            });
        }}
      >
        <style ref={watermarkRules} />
        <style ref={guideRules} />
        {!preparing && (
          <SuperDocEditor
            ref={editor}
            key={mountKey.current + (offline ? '-offline' : '')}
            document={documentSource}
            workerUrls={room?.workerUrls}
            hideToolbar
            ui={wordUi}
            contained
            documentMode={readOnly || tool ? 'viewing' : 'editing'}
            layoutEngineOptions={layoutOptions}
            telemetry={{ enabled: false }}
            zoom={{ mode: 'fit-width', fitWidth: { max: 110, padding: 24 } }}
            renderLoading={() => null}
            onReady={({ superdoc }) => {
              ready.current = true;
              setInstance(superdoc);
            }}
            onEditorUpdate={
              readOnly || tool
                ? undefined
                : () => {
                    changed();
                    notebook.refresh();
                  }
            }
            onContentError={() => {
              if (!ready.current && room) {
                setOffline(true);
                setBodyStatus('正文实时同步不可用，已改为本地编辑。');
              } else if (!ready.current) setFailed(true);
              else setNotice('部分内容无法显示，请核对原件。');
            }}
            onException={() => {
              if (!ready.current && room) {
                setOffline(true);
                setBodyStatus('正文实时同步不可用，已改为本地编辑。');
              } else if (!ready.current) setFailed(true);
              else setNotice('编辑器遇到问题，请核对文档。');
            }}
          />
        )}
        <WordFirstPage
          key={'first-' + mountKey.current}
          canvas={canvas}
          ready={!preparing && loaded}
        />
      </div>
      {workspace?.onOpenDocx && !readOnly && (
        <input
          hidden
          ref={docxInput}
          type="file"
          accept=".docx"
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            if (files.length) openFile(files);
          }}
        />
      )}
      {layingOutPaste && (
        <div role="status" className="word-notice">
          正在排版粘贴内容…
        </div>
      )}
      {(browserPaste || (supplement && selectionDoc?.applied)) && !notice && !tool && (
        <div className="word-notice word-paste-notice">
          <span>
            {browserPaste
              ? browserPaste.message + '。可拖入原稿补齐。'
              : 'Word 未附带全部字段或自动分页'}
          </span>
          <button
            type="button"
            disabled={busy || !loaded}
            onClick={() => refPicker.current?.click()}
          >
            {browserPaste ? '选择文件' : '从原稿补齐'}
          </button>
          <input
            type="file"
            hidden
            ref={refPicker}
            accept=".docx"
            onChange={(e) => {
              const original = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (original) void supplementFrom(original);
            }}
          />
          <button
            type="button"
            aria-label="关闭粘贴提示"
            onClick={() => {
              setBrowserPaste(undefined);
              setSupplement(false);
            }}
          >
            ×
          </button>
        </div>
      )}
      {(notice || (bodyStatus && !outdated)) && (
        <div role="status" className="word-notice">
          {notice || bodyStatus}
        </div>
      )}
      {outdated && !notice && !busy && !choosing && workspace?.reloadFile && (
        <div role="status" className="word-notice word-paste-notice">
          {dirty
            ? '文档已更新，请将当前修改另存为副本。'
            : tool
              ? '文档已更新，结束书写后可载入新版。'
              : '工作空间中有新版本。'}
          {dirty && workspace.onSavedCopy && (
            <button onClick={() => chooseFolder(true)}>另存为</button>
          )}
          {!dirty && !tool && <button onClick={reloadWord}>载入新版</button>}
        </div>
      )}
      {workspace && !readOnly && active && choosing && (
        <WorkspaceSaveDialog
          scope={workspace.wordScope}
          id={workspace.id}
          course={workspace.courseName}
          initialName={label}
          initialFolder={workspace.initialFolder}
          newHandout={workspace.newHandout}
          canManageHandouts={!!workspace.canManageHandouts}
          saveAs={saveAs}
          busy={busy}
          error={saveError}
          onCancel={() => {
            setChoosing(false);
          }}
          onSave={save}
        />
      )}
    </section>
  );
}

export default function WordEditor(props: Props) {
  const [session, setSession] = useState<WordSession>(() => ({}));
  const keep = props.resident !== false || props.active || props.dirty;
  const [sleeping, sleep] = useState(!keep);
  const [source, setSource] = useState(props.file);
  if (keep && sleeping) sleep(false);
  useEffect(
    () => () => {
      if (source) preparedFiles.delete(source);
    },
    [source],
  );
  useEffect(() => {
    if (keep || sleeping) return;
    let timer: number;
    const release = () => {
      const view = session.capture?.();
      if (view === null) {
        timer = window.setTimeout(release, 1000);
        return;
      }
      if (view) session.position = view;
      if (session.saved) setSource(session.saved);
      sleep(true);
    };
    // Delay eviction only for an already mounted recent editor. Never wake a sleeping one.
    timer = window.setTimeout(release, props.quickReturn ? 12000 : 0);
    return () => clearTimeout(timer);
  }, [keep, sleeping, session, props.quickReturn]);
  if (sleeping) return null;
  return (
    <MountedWordEditor
      key={source?.lastModified}
      {...props}
      session={session}
      file={source}
      reloadFile={(next) => {
        setSession({ saved: next });
        props.onRename(props.id, next.name);
        setSource(next);
      }}
    />
  );
}
function MountedWordEditor(props: Props) {
  return props.id.startsWith('handout:') && !props.newHandout ? (
    <HandoutEditor {...props} />
  ) : (
    <DocumentEditor {...props} />
  );
}
function HandoutEditor(props: Props) {
  const { wordScope: scope, id, dirty, readOnly, active } = props;
  const [lesson, setLesson] = useState<Snapshot>();
  const [previous, remember] = useState<{ before: Snapshot; after: number }>();
  const [mode, setMode] = useState<'edit' | 'read'>('edit');
  const [tool, pen] = useState<Pen>();
  const [preview, setPreview] = useState(false);
  const readAction = useRef<() => void>(null);
  const [dialog, show] = useState<{ quote?: string }>();
  const [notice, setNotice] = useState('');
  const [zoom, setZoom] = useState(0);
  const [page, setPage] = useState({ index: 1, count: 1, scale: 1 });
  const revision = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (dirty && !readOnly) return;
    let generation = 0;
    let requested: Snapshot['record'] | undefined;
    const subscription = liveQuery(() => listWorkspaceFiles(scope, !readOnly)).subscribe({
      next: (records) => {
        const row = records.find((row) => row.id === id);
        // Unrelated saves notify every open handout in this course. Avoid
        // reading the same version from storage again for each notification.
        if (
          row &&
          requested?.savedAt === row.savedAt &&
          requested.draft === row.draft &&
          requested.activities === row.activities
        )
          return;
        requested = row;
        const ticket = ++generation;
        if (!row) {
          setLesson(undefined);
          setNotice('稿件已更改，请重新打开。');
          return;
        }
        void snapshot(scope, row).then(
          (next) => {
            if (generation !== ticket) return;
            if (revision.current !== row.savedAt) {
              revision.current = row.savedAt;
              show(undefined);
            }
            if (readOnly) next.book = publicBook(next.book);
            setLesson((old) =>
              old?.record.savedAt === row.savedAt &&
              old.record.draft === row.draft &&
              old.record.activities === row.activities
                ? old
                : next,
            );
          },
          () => {
            if (ticket === generation) {
              requested = undefined;
              setNotice('请刷新讲义后重试。');
            }
          },
        );
      },
      error: () => setNotice('无法读取讲义。'),
    });
    return () => {
      generation++;
      subscription.unsubscribe();
    };
  }, [scope, id, dirty, readOnly]);
  const student = useMemo(() => lesson && { ...lesson, book: publicBook(lesson.book) }, [lesson]);
  if (!lesson || (readOnly && lesson.record.draft))
    return notice ? <p role="alert">{notice}</p> : <WordPending />;
  const pending = lesson.book.items.filter((i) => i.review && i.activity.kind === 'scene').length;
  // Keep older unpublished drafts reviewable before publication.
  const RevisionDialog = pending ? LessonDialog : WordRevision;
  const published = !lesson.record.draft;
  const canEdit = !readOnly && !published;
  const editing = canEdit && mode === 'edit';
  const teacher = !readOnly && !preview;
  const current = teacher ? lesson : student!;
  const storage = readingKey(
    scope,
    id,
    lesson.record.savedAt,
    readOnly ? 'student' : preview ? 'preview' : 'teacher',
  );
  function open(quote?: string) {
    if (dirty) {
      setNotice('请先保存正文修改。');
      return;
    }
    show({ quote });
  }
  async function handle(work: () => Promise<void>) {
    setNotice('');
    try {
      await work();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '请重新打开重试。');
    }
  }
  const exportFile = (kind: 'practice' | 'teacher') =>
    void handle(async () => {
      const blob = await exportLesson(current, kind);
      const link = document.createElement('a');
      const url = URL.createObjectURL(await embedWordFonts(blob));
      link.href = url;
      link.download = blob.name.replace(
        /\.docx$/i,
        kind === 'teacher' ? ' · 含解答.docx' : ' · 练习.docx',
      );
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  const printLabel = teacher ? '打印含解答版' : '打印 / PDF';
  const levels = [0.5, 0.65, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
  const ratio = zoom > 0 ? zoom : page.scale;
  const prevZoom = levels.filter((v) => v < ratio - 0.001).at(-1);
  const nextZoom = levels.find((v) => v > ratio + 0.001);
  return (
    <section className="word-pane wl-workspace" data-mode={editing ? 'edit' : 'read'}>
      {!editing && (
        <div className="wl-toolbar">
          <div className="wl-identity">
            {props.onBrowse && (
              <button aria-label="返回讲义" title="返回讲义" onClick={props.onBrowse}>
                <ChevronLeft />
              </button>
            )}
            <FileVisual kind="doc" name={props.name} />
            <span>{props.courseName}</span>
            <ChevronRight />
            <strong title={props.name}>{props.name.replace(/\.docx$/i, '')}</strong>
            {props.syncLabel && (
              <span title={props.syncLabel} aria-label={props.syncLabel}>
                {props.syncLabel === '已同步' ? <CloudCheck /> : <Cloud />}
              </span>
            )}
          </div>
          {canEdit ? (
            <div className="wl-modes" role="group" aria-label="讲义模式">
              <button
                aria-pressed={editing}
                onClick={() => {
                  setNotice('');
                  pen(undefined);
                  setMode('edit');
                }}
              >
                <Keyboard />
                编辑
              </button>
              <button aria-pressed="true" disabled>
                <BookOpen />
                阅读
              </button>
            </div>
          ) : (
            <span className="wl-reading-label">
              <BookOpen />
              阅读
            </span>
          )}
          <div className="wl-options">
            {!readOnly && (
              <button
                className="wl-preview-toggle"
                aria-pressed={preview}
                aria-label="学生视角"
                title={preview ? '退出学生视角' : '学生视角'}
                onClick={() => setPreview(!preview)}
              >
                <Eye />
                <span>学生视角</span>
              </button>
            )}
            <div className="wl-zoom">
              <button
                aria-label="缩小"
                title="缩小"
                disabled={!prevZoom}
                onClick={() => prevZoom && setZoom(prevZoom)}
              >
                <Minus />
              </button>
              <label>
                <span>{Math.round(ratio * 100)}%</span>
                <select
                  aria-label="讲义缩放"
                  value={zoom}
                  onChange={(e) => setZoom(+e.target.value)}
                >
                  <option value={0}>适合页宽</option>
                  <option value={-1}>整页</option>
                  {levels.map((v) => (
                    <option key={v} value={v}>
                      {Math.round(v * 100)}%
                    </option>
                  ))}
                </select>
              </label>
              <button
                aria-label="放大"
                title="放大"
                disabled={!nextZoom}
                onClick={() => nextZoom && setZoom(nextZoom)}
              >
                <Plus />
              </button>
            </div>
            <button
              className="wl-print"
              title={printLabel}
              aria-label={printLabel}
              onClick={() =>
                void handle(async () =>
                  printPaper(teacher ? await exportLesson(current, 'teacher') : current.file),
                )
              }
            >
              <Printer />
            </button>
            <details
              className="wl-exports"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector('summary')?.focus();
                }
              }}
            >
              <summary aria-label="导出">
                <Download />
                <span>导出</span>
                <ChevronDown />
              </summary>
              <div
                onClick={(e) => {
                  e.currentTarget.closest('details')!.open = false;
                }}
              >
                <button onClick={() => exportFile('practice')}>导出练习版</button>
                {teacher && <button onClick={() => exportFile('teacher')}>含解答版</button>}
                <button
                  onClick={() => {
                    const link = document.createElement('a');
                    const url = URL.createObjectURL(current.file);
                    link.href = url;
                    link.download = current.file.name;
                    link.click();
                    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
                  }}
                >
                  下载讲义原文
                </button>
              </div>
            </details>
          </div>
        </div>
      )}
      {(editing || (published && teacher)) && (
        <div className="wl-bar">
          {canEdit && previous?.after === lesson.record.savedAt && !dirty && (
            <button
              onClick={() =>
                void handle(async () => {
                  await storeLesson(scope, lesson.record, previous.before);
                  remember(undefined);
                  pen(undefined);
                  setMode('edit');
                })
              }
            >
              撤销讲义修改
            </button>
          )}
          {published && !readOnly && (
            <button
              onClick={() =>
                void handle(async () => {
                  const file = new File(
                    [lesson.file],
                    lesson.file.name.replace(/\.docx$/i, ' · 修订.docx'),
                    { type: lesson.file.type },
                  );
                  if (
                    !(await importWorkspaceFile(scope, file, '讲义', 'doc', [], {
                      canManage: true,
                      templated: lesson.record.templated,
                      activities: serializeBook(lesson.book),
                      revision: true,
                    }))
                  )
                    throw Error('已有相同修订稿。');
                  setNotice('已创建修订稿，请在「草稿」中打开。');
                })
              }
            >
              新建修订稿
            </button>
          )}
        </div>
      )}
      {notice && (
        <div className="wl-bar" role="status">
          {notice}
          <button onClick={() => setNotice('')}>关闭</button>
        </div>
      )}
      {editing ? (
        <DocumentEditor
          {...props}
          key={lesson.record.savedAt}
          file={lesson.file}
          lesson={lesson}
          readAction={readAction}
          pendingReviews={pending}
          readLesson={() => {
            pen(undefined);
            readAction.current?.();
          }}
          drawLesson={() => {
            pen('pen');
            readAction.current?.();
          }}
          onLesson={open}
          onCommit={(next) => {
            if (next !== lesson) remember(undefined);
            if (!next) return;
            setLesson(next);
            setNotice('');
            setMode('read');
          }}
        />
      ) : (
        <LessonReader
          key={storage}
          control={{ mode: tool, pen, syncInk: !!props.syncLabel && props.visible !== false }}
          answers={{
            storage,
            grade: async (q, selected) => {
              if (readOnly)
                return submitChoice(scope, id, lesson.record.savedAt, q.stem, selected, isFill(q));
              if (isFill(q)) {
                const original = lesson.book.fills?.find((row) => row.stem === q.stem);
                const grade = original && gradeFill(original, selected);
                if (!grade) throw Error('请检查各空的标准答案和填写内容。');
                return grade;
              }
              const original = lesson.book.choices?.find((row) => row.stem === q.stem);
              const grade = original && gradeChoice(original, selected);
              if (!grade) throw Error('请先在题目工具栏设置正确答案。');
              return grade;
            },
          }}
          lesson={current}
          course={props.courseName}
          courseTitle={props.courseTitle}
          onPage={setPage}
          setZoom={setZoom}
          page={page}
          zoom={zoom}
          storage={storage}
          fallback={<DocumentEditor {...props} file={current.file} lesson={current} readOnly />}
          quote={(text) => {
            if (!props.onQuote(props.name, text)) setNotice('引用超过 4000 字，请缩短草稿。');
            else setNotice('已放入聊天输入框，可编辑后再发送。');
          }}
        />
      )}
      {dialog && editing && active && (
        <RevisionDialog
          key={'revision-' + lesson.record.savedAt}
          scope={scope}
          source={lesson}
          {...dialog}
          close={() => show(undefined)}
          onSaved={(next) => {
            remember({ before: lesson, after: next.record.savedAt });
            setLesson(next);
            show(undefined);
            setNotice('已保存到草稿。');
          }}
        />
      )}
    </section>
  );
}
