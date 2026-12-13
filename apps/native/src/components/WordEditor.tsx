import { clipboardFiles } from '../lib/clipboard-files';
import { picture } from './WordInsertDialog';
import { insertionPoint, insertWordContent } from './word-insert';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { SuperDocEditor, type SuperDocRef, type SuperDocInstance } from '@superdoc/react';
import { Download, Save, MessageSquareQuote, FileText, LoaderCircle } from 'lucide-react';
import { accountStorageKey } from '../data/browser-runtime';
import { saveWorkspaceFile } from '../data/workspace-files';
import '@superdoc/react/style.css';
import { wordFilename, type CourseFolder } from '../lib/course-files';
import WorkspaceSaveDialog, { type WorkspaceEditorProps } from './WorkspaceSaveDialog';
import WordRibbon from './WordRibbon';
import { alignDocumentCaret } from './word-equation-edit';
import { bindWordZoom } from './word-zoom';
import './word-editor.css';

const paragraphMarksKey = 'syntara.native.word.paragraph-marks.v1';

function showParagraphMarks() {
  try {
    return localStorage.getItem(accountStorageKey(paragraphMarksKey)) !== 'false';
  } catch {
    return true;
  }
}

type Props = WorkspaceEditorProps & { onQuote: (name: string, text: string) => boolean };

export default function WordEditor({
  id,
  file,
  name,
  wordScope,
  courseName,
  initialFolder,
  onSaved,
  active,
  dirty,
  onDirty,
  onRename,
  onQuote,
  readOnly = false,
}: Props) {
  const editor = useRef<SuperDocRef>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const version = useRef(0);
  const ready = useRef(false);
  const [instance, setInstance] = useState<SuperDocInstance | null>(null);
  const [layoutOptions] = useState(() => ({ showFormattingMarks: showParagraphMarks() }));
  const loaded = instance !== null;
  useEffect(() => {
    if (!instance || !active) return;
    // Document tabs stay mounted. Apply the latest view preference on return.
    instance.setShowFormattingMarks(showParagraphMarks());
    function remember({ showFormattingMarks }: { showFormattingMarks: boolean }) {
      try {
        localStorage.setItem(accountStorageKey(paragraphMarksKey), String(showFormattingMarks));
      } catch {
        // The editor can still toggle marks when storage is unavailable.
      }
    }
    instance.on('formatting-marks-change', remember);
    return () => {
      instance.off('formatting-marks-change', remember);
    };
  }, [active, instance]);
  useEffect(() => {
    if (active && instance && canvas.current) return alignDocumentCaret(canvas.current, instance);
  }, [active, instance]);
  useEffect(() => {
    if (active && instance && canvas.current) return bindWordZoom(canvas.current, instance);
  }, [active, instance]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [label, setLabel] = useState(name.replace(/\.docx$/i, ''));
  useEffect(() => {
    setLabel(name.replace(/\.docx$/i, ''));
  }, [name]);
  const filename = wordFilename(label);

  function chooseFolder() {
    if (!loaded || busy) return;
    setNotice('');
    setSaveError('');
    setChoosing(true);
  }

  function changed() {
    if (!ready.current) return;
    version.current++;
    if (!dirty) onDirty(id, true);
    setNotice('');
  }

  async function save(destination?: { name: string; folder: CourseFolder }) {
    const instance = editor.current?.getInstance();
    if (!instance || busy || !loaded) return;
    const current = version.current;
    setBusy(true);
    setNotice('');
    try {
      const blob = await instance.export({
        triggerDownload: false,
        commentsType: 'external',
        isFinalDoc: false,
      });
      if (!blob?.size) throw new Error();
      if (!destination) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        setNotice('已请求下载，请检查下载列表');
      } else {
        const { name, folder } = destination;
        await saveWorkspaceFile(wordScope, id, name, blob, folder);
        if (!editor.current) return;
        setLabel(name.slice(0, -5));
        onRename(id, name);
        setSaved(true);
        onSaved(folder);
        setChoosing(false);
        if (current === version.current) onDirty(id, false);
      }
    } catch {
      if (destination) setSaveError('本机保存失败，请重试或取消后导出 DOCX 副本。');
      else setNotice('导出失败，请重试。');
    } finally {
      setBusy(false);
    }
  }
  function keyDown(event: KeyboardEvent) {
    if ((event.target as Element).closest('dialog')) return;
    if (
      event.currentTarget.querySelector('.we-mode') &&
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 's'
    ) {
      event.preventDefault();
      setNotice('请先按回车完成公式或按 Esc 取消，再保存文档');
      return;
    }
    if (active && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      event.stopPropagation();
      chooseFolder();
    }
  }
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  function quote() {
    const selection = editor.current?.getInstance()?.ui.selection.getSnapshot();
    const text =
      selection?.status === 'ready' && !selection.empty ? selection.quotedText.trim() : '';
    if (!text) return setNotice('请先在文档里选中一段文字');
    if (!onQuote(filename, text)) return setNotice('引用后将超过 4000 字，请缩短选文或草稿。');
    setNotice('选文已放入聊天输入框');
  }
  if (failed)
    return (
      <p role="alert">无法打开这份 Word 文档。请检查文件是否损坏或加密，再用 .docx 格式重试。</p>
    );
  return (
    <section
      className="word-pane"
      aria-label="Word 文档"
      onKeyDownCapture={readOnly ? undefined : keyDown}
    >
      {readOnly ? (
        <div className="word-actions">
          <span>讲义 · 只读</span>
          <button type="button" disabled={!loaded} onClick={quote}>
            引用
          </button>
          <button type="button" disabled={!loaded || busy} onClick={() => void save()}>
            导出
          </button>
        </div>
      ) : (
        <WordRibbon
          canvas={canvas}
          instance={active ? instance : null}
          notice={setNotice}
          changed={changed}
          actions={
            <>
              <button
                type="button"
                title="引用选中的文字到聊天"
                aria-label="引用到聊天"
                disabled={!loaded}
                onMouseDown={(e) => e.preventDefault()}
                onClick={quote}
              >
                <MessageSquareQuote />
                <span>引用</span>
              </button>
              <button
                type="button"
                title="保存到工作空间 (⌘/Ctrl S)"
                aria-label="保存到工作空间"
                disabled={!loaded || busy}
                aria-haspopup="dialog"
                onClick={chooseFolder}
              >
                {busy ? <LoaderCircle /> : <Save />}
                <span>保存</span>
              </button>
              <button
                type="button"
                title="导出 Word 副本"
                aria-label="导出 DOCX"
                className="word-primary"
                disabled={!loaded || busy}
                onClick={() => void save()}
              >
                <Download />
                <span>导出</span>
              </button>
            </>
          }
        />
      )}
      <div
        className="word-canvas"
        ref={canvas}
        onPasteCapture={(event) => {
          if (
            readOnly ||
            !active ||
            !instance ||
            (event.target as Element).closest('input,textarea:not([data-v2-ime-host]),dialog')
          )
            return;
          const images = clipboardFiles(event.clipboardData).filter((file) =>
            file.type.startsWith('image/'),
          );
          if (!images.length) return;
          event.preventDefault();
          event.stopPropagation();
          if (images.length > 1) return setNotice('请每次粘贴一张图片');
          const selection = instance.ui.selection.getSnapshot();
          const target = insertionPoint(selection.selectionTarget);
          if (!target || selection.status !== 'ready')
            return setNotice('请先在正文中点击要插入的位置');
          const revision = version.current;
          void picture(images[0])
            .then(async (item) => {
              if (editor.current?.getInstance() !== instance) return;
              if (revision !== version.current) return setNotice('正文已变化，请重新粘贴');
              await insertWordContent(instance, target, item);
            })
            .catch(() => setNotice('图片粘贴失败，请使用 10 MB 以内的 PNG 或 JPEG 图片'));
        }}
      >
        <SuperDocEditor
          ref={editor}
          document={file}
          hideToolbar
          contained
          documentMode={readOnly ? 'viewing' : 'editing'}
          layoutEngineOptions={layoutOptions}
          telemetry={{ enabled: false }}
          zoom={{ mode: 'fit-width', fitWidth: { max: 110, padding: 24 } }}
          renderLoading={() => (
            <div role="status" className="word-loading">
              正在打开文档…
            </div>
          )}
          onReady={({ superdoc }) => {
            ready.current = true;
            setInstance(superdoc);
          }}
          onEditorUpdate={readOnly ? undefined : changed}
          onContentError={() => {
            if (!ready.current) setFailed(true);
            else setNotice('部分内容无法显示，请核对原件。');
          }}
          onException={() => {
            if (!ready.current) setFailed(true);
            else setNotice('编辑器遇到问题，请核对文档。');
          }}
        />
      </div>
      <footer>
        <FileText size={16} className="cp-doc-icon" />
        <input
          aria-label="文档名称"
          value={label}
          disabled={readOnly || !loaded}
          maxLength={90}
          onChange={(e) => {
            setLabel(e.target.value);
            changed();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          onBlur={() => {
            setLabel(filename.slice(0, -5));
            onRename(id, filename);
          }}
        />
        <span role="status">
          {notice ||
            (readOnly
              ? '讲义 · 只读'
              : dirty
                ? '有未保存的修改'
                : saved
                  ? '已保存到本机'
                  : '仅在本机编辑')}
        </span>
      </footer>
      {!readOnly && active && choosing && (
        <WorkspaceSaveDialog
          scope={wordScope}
          id={id}
          course={courseName}
          initialName={label}
          initialFolder={initialFolder}
          busy={busy}
          error={saveError}
          onCancel={() => setChoosing(false)}
          onSave={save}
        />
      )}
    </section>
  );
}
