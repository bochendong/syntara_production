import { speedUpCourse } from '../../data/handout-exam';
import headerUrl from '../../assets/handouts/speed-up-header.jpg?url';
import footerUrl from '../../assets/handouts/speed-up-footer.jpg?url';
import { addHandoutBands } from './handout-bands';
import { preparePython } from '../word-python-docx';
import { PreparedWordFiles } from '../word-session';
import JSZip from 'jszip';
import { BlankDOCX, getFileObject } from 'superdoc';
import { useBundledWordFonts } from '../../data/word-font-export';
import { ensureWordFonts } from '../../data/word-fonts';
import { blankWordStyles } from '../../data/word-defaults';
import { prepareCellMath } from '../word-cell-math';
import { measureCellMath } from '../word-cell-render';
import { unpackInk } from '../word-docx-ink';
import type { WordPaper } from '../word-paper';
import type { Mark } from '../../data/paper-ink';
import { exportLesson } from '../../data/teaching-paper';
import { prepareWordFile } from '../word-relationships';
import { useEffect, useState } from 'react';
import type { DocumentEditorProps } from './types';

async function artwork(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw Error('无法加载讲义页眉页脚。');
  return response.arrayBuffer();
}

export async function newWordFile(course?: string) {
  const template = await getFileObject(
    BlankDOCX,
    '未命名文档.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  const zip = await JSZip.loadAsync(await template.arrayBuffer());
  const styles = await zip.file('word/styles.xml')?.async('string');
  if (!styles) throw new Error('缺少空白文档样式');
  zip.file('word/styles.xml', blankWordStyles(styles));
  if (course) {
    const [header, footer] = await Promise.all([artwork(headerUrl), artwork(footerUrl)]);
    await addHandoutBands(zip, course, header, footer);
  }
  return new File(
    [await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })],
    template.name,
    { type: template.type },
  );
}

export const preparedFiles = new PreparedWordFiles();

export function useWordDocument(props: DocumentEditorProps) {
  const { file, lesson } = props;
  const workspace = 'answer' in props ? undefined : props;
  const { readOnly = false, dirty } = workspace ?? {};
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
  const course =
    workspace?.newHandout && workspace.canManageHandouts
      ? speedUpCourse([workspace.courseName, workspace.courseTitle].join(' '))
      : undefined;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (file || readOnly) return;
    let live = true;
    void newWordFile(course).then(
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
  }, [file, readOnly, course]);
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

  return { source, reading, editableInk, copy, blank, fontState, setFontState, failed, setFailed };
}
export type WordDocument = ReturnType<typeof useWordDocument>;
