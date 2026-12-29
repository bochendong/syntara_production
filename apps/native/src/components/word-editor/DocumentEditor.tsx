import { useWordPython } from '../useWordPython';
import { PythonLayer } from '../WordPython';
import { WordFirstPage } from '../WordOpening';
import { WorkspaceHeaderSlot } from '../WorkspaceHeaderSlot';
import WordRibbonTip from '../WordRibbonTip';
import { BookOpen, Sparkles, Save, SaveAll, LoaderCircle } from 'lucide-react';
import { WordPageInk } from '../WordPageInk';
import type { Pen, Mark } from '../../data/paper-ink';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { SuperDocEditor, type SuperDocRef, type SuperDocInstance } from '@superdoc/react';
import WorkspaceSaveDialog from '../WorkspaceSaveDialog';
import type { WordQuestion } from '../../../../../lib/word-question';
import WordRibbon from '../WordRibbon';
import { wordDocumentTarget } from '../word-shortcuts';

import type { DocumentEditorProps } from './types';
import { useWordDocument } from './useWordDocument';
import { useWordView } from './useWordView';
import { ExamSection } from './ribbon-extension';
import { WordResponseLayer } from './WordResponseLayer';
import { BlankEquationContext, type BlankCommands } from './blank-equation';
import { useAnswerSelection } from './useAnswerSelection';
import { useWordPaste } from './useWordPaste';
import { useWordCollaboration } from './useWordCollaboration';
import { useWordSession } from './useWordSession';
import { useWordSave } from './useWordSave';

const wordUi = { comments: false } as const;

export function DocumentEditor(props: DocumentEditorProps) {
  const { file, active, lesson, onLesson } = props;
  const answer = 'answer' in props ? props.answer : undefined;
  const workspace = 'answer' in props ? undefined : props;
  const { readOnly = false, dirty, syncLabel } = workspace ?? {};
  const editor = useRef<SuperDocRef>(null);
  const version = useRef(0);
  const ready = useRef(false);
  const [choices, setChoices] = useState<WordQuestion[]>(() => [
    ...(lesson?.book.choices ?? []),
    ...(lesson?.book.fills ?? []),
  ]);
  const [instance, setInstance] = useState<SuperDocInstance | null>(null);
  const paperZoom = useContext(ExamSection)?.zoom;
  useLayoutEffect(() => {
    if (instance && paperZoom) return paperZoom.connect(instance);
  }, [instance, paperZoom]);
  const loaded = instance !== null;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [tool, pen] = useState<Pen>();
  const inkSnapshot = useRef<{ ready: boolean; marks: Mark[] } | null>(null);
  // The ribbon only needs to know if paste undo would discard ink. Keep the strokes
  // in the imperative snapshot so drawing doesn't rerender the entire editor.
  const [hasInk, setHasInk] = useState(false);
  const captureInk = useCallback((next: { ready: boolean; marks: Mark[] } | null) => {
    inkSnapshot.current = next;
    if (next) setHasInk(!!next.marks.length);
  }, []);
  const [turningPage, setTurningPage] = useState(false);

  const feedback = { busy, setBusy, setNotice };
  const document = useWordDocument(props);
  const { source, copy, blank, reading, editableInk, failed, setFailed, fontState, setFontState } =
    document;
  const isAnswer = !!answer;
  const responseOnly = !!(answer?.response || answer?.solution);
  const embedded = answer?.handout;
  const inlineWord = !!embedded;
  const locked = readOnly || responseOnly || !!embedded?.preview;
  // A solution may be toggled while this part of the exam is still loading.
  // SuperDoc cannot change document mode until it has emitted onReady.
  const [initialResponseOnly] = useState(responseOnly);
  const viewing =
    readOnly || embedded?.preview || tool || (loaded ? responseOnly : initialResponseOnly);
  const canvas = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!inlineWord || !instance) return;
    // After Word fits a saved document into a smaller box its scroll view can
    // retain the bottom offset. Start at the first line, even in attempt history.
    const root = canvas.current!;
    let frame = 0;
    const start = () => {
      const port = root.querySelector('.superdoc__sub-document');
      if (port) port.scrollTop = 0;
    };
    const stop = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(start);
    });
    const observe = () => {
      const page = root.querySelector('.superdoc-page');
      if (!page) return;
      mount.disconnect();
      stop.observe(page);
    };
    const mount = new MutationObserver(observe);
    mount.observe(root, { childList: true, subtree: true });
    observe();
    const cleanup = () => {
      cancelAnimationFrame(frame);
      mount.disconnect();
      stop.disconnect();
    };
    root.addEventListener('pointerdown', cleanup, { once: true });
    root.addEventListener('wheel', cleanup, { once: true });
    return () => {
      cleanup();
      root.removeEventListener('pointerdown', cleanup);
      root.removeEventListener('wheel', cleanup);
    };
  }, [inlineWord, instance]);
  const blankCommands = useRef<BlankCommands | null>(null);
  const refs = { canvas, editor, version, inkSnapshot };
  const { promptParagraphs, promptBlocks, selectBody, onCellTab } = useAnswerSelection({
    instance,
    canvas,
    answer,
    active,
    file,
    readOnly: locked,
    setNotice,
  });
  const paste = useWordPaste({
    props,
    refs,
    feedback,
    instance,
    tool,
    blank,
    promptBlocks,
    ready,
    setInstance,
    changed,
  });
  const {
    onPaste,
    selectionDoc,
    mountKey,
    supplement,
    setSupplement,
    browserPaste,
    setBrowserPaste,
    refPicker,
    docxInput,
    pasting,
    layingOutPaste,
    openFile,
    pasteHistory,
    supplementFrom,
  } = paste;
  const editorFile = selectionDoc?.applied
    ? selectionDoc.layout.display
    : source && copy
      ? copy.file
      : (file ?? blank);

  const { layoutOptions, guideId, guides, setGuides, watermarkRules, guideRules } = useWordView({
    instance,
    active,
    readOnly: locked,
    answer: isAnswer,
    handout: !!(lesson || workspace?.newHandout),
    editorFile,
    document,
    canvas,
  });
  const collaboration = useWordCollaboration({
    workspace,
    instance,
    editorFile,
    selectionDoc: !!selectionDoc,
    document,
    tool,
    changed,
  });
  const {
    room,
    offline,
    goOffline,
    documentSource,
    bodyStatus,
    wordBase,
    outdated,
    papers,
    insertedIds,
    addPage,
    inkStorage,
    inkHistory,
  } = collaboration;
  const notebook = useWordPython(readOnly ? undefined : lesson?.book.cells, {
    questions: choices,
    instance,
    changed,
    notice: setNotice,
  });

  const {
    filename,
    label,
    save,
    saveInPlace,
    chooseFolder,
    choosing,
    setChoosing,
    saveAs,
    saveError,
    reloadWord,
    locating,
  } = useWordSave({
    props,
    refs,
    feedback,
    loaded,
    editableInk,
    tool,
    selectionDoc,
    notebook,
    choices,
    collaboration,
  });
  const setComposing = useWordSession({
    session: workspace?.session,
    instance,
    canvas,
    pasting,
    locating,
    blocked: !!(dirty || busy || choosing || tool || layingOutPaste || turningPage),
  });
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

  function changed() {
    if (!ready.current) return;
    // SuperDoc emits updates per block. Notify the workspace once for one
    // insertion, while still invalidating pending saves on every edit.
    version.current++;

    if (!paste.recordChange()) return;
    if (answer && instance) answer.changed(instance);
    if (workspace && !dirty) workspace.onDirty(workspace.id, true);
    setNotice('');
  }

  function editorFailure(message: string) {
    if (!ready.current && room) goOffline();
    else if (!ready.current) setFailed(true);
    else setNotice(message);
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
      wordDocumentTarget(event.target) &&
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
        locked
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
      {embedded && !embedded.strip ? null : readOnly ? (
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
          handout={embedded}
          guides={guides}
          onGuides={setGuides}
          promptBlocks={answer && !embedded ? promptBlocks : undefined}
          fixedGrid={!!answer?.table}
          onCellTab={answer?.table ? onCellTab : undefined}
          responseOnly={responseOnly}
          reviewing={!!answer?.solution}
          blankCommands={answer?.response && !answer.solution ? blankCommands : undefined}
          instance={active && !tool ? instance : null}
          writing={!!tool}
          pasteHistory={
            selectionDoc && !hasInk
              ? { action: selectionDoc.applied ? 'undo' : 'redo', run: pasteHistory }
              : undefined
          }
          chooseDocx={workspace?.onOpenDocx ? () => docxInput.current?.click() : undefined}
          onDraw={draw}
          drawing={
            editableInk &&
            instance && (
              <WordPageInk
                snapshot={captureInk}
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
                onPage={addPage}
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
        data-answer-grid={answer?.table ? true : undefined}
        data-answer-box={answer?.answerBox || undefined}
        onPointerDownCapture={(event) => {
          if (
            answer?.table &&
            (event.target as Element).closest(
              '.sd-table-move-handle,.v2-table-move-handle,.sd-table-resize-handle,.v2-table-resize-handle',
            )
          ) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        data-word-document={guideId}
        data-word-guides={guides && !embedded ? guideId : undefined}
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
          if (locked) return;
          const files = Array.from(e.dataTransfer.files);
          if (!files.some((f) => /[.]docx$/i.test(f.name))) return;
          e.preventDefault();
          e.stopPropagation();
          openFile(files, true);
        }}
        onCompositionStartCapture={() => {
          setComposing(true);
        }}
        onCompositionEndCapture={() => {
          setComposing(false);
        }}
        onPasteCapture={locked ? undefined : onPaste}
      >
        <style ref={watermarkRules} />
        <style ref={guideRules} />
        {!preparing && (
          <SuperDocEditor
            ref={editor}
            key={mountKey + (offline ? '-offline' : '')}
            document={documentSource}
            workerUrls={room?.workerUrls}
            hideToolbar
            ui={wordUi}
            contained
            documentMode={viewing ? 'viewing' : 'editing'}
            layoutEngineOptions={layoutOptions}
            telemetry={{ enabled: false }}
            zoom={
              paperZoom
                ? { mode: 'manual' }
                : embedded
                  ? { mode: 'fit-width', fitWidth: { max: 200, padding: 8 } }
                  : { mode: 'fit-width', fitWidth: { max: 110, padding: 24 } }
            }
            renderLoading={() => null}
            onReady={({ superdoc }) => {
              ready.current = true;
              setInstance(superdoc);
            }}
            onEditorUpdate={
              locked || tool
                ? undefined
                : () => {
                    changed();
                    notebook.refresh();
                  }
            }
            onContentError={() => editorFailure('部分内容无法显示，请核对原件。')}
            onException={() => editorFailure('编辑器遇到问题，请核对文档。')}
          />
        )}
        {(responseOnly || answer?.answerBox || answer?.scratch) && instance && answer && (
          <BlankEquationContext.Provider value={blankCommands}>
            <WordResponseLayer canvas={canvas} instance={instance} answer={answer} />
          </BlankEquationContext.Provider>
        )}
        <WordFirstPage key={'first-' + mountKey} canvas={canvas} ready={!preparing && loaded} />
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
