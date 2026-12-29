import { PythonTools } from './WordPython';
import type { Notebook } from './useWordPython';
import { optionsOf } from '../../../../lib/word-question';
import {
  continuationOwner,
  equationCell,
  nestedParagraphAt,
  nestedTextOffset,
} from './word-equation-layout';
import { measureCellMath, paintEquation, wrapCellMath } from './word-cell-render';
import { useWordPicture, PictureTools } from './WordPicture';
import WordInsertBar from './WordInsertBar';
import WordContextMenu, { useWordContext } from './WordContextMenu';
import { selectionLocked } from './word-context';
import { TableGrid, TableTools, useWordTable, type TableActions } from './WordTable';
import { extendCellRange, cellEndpoints, clearCellRange } from './word-table-selection';
import WordTableDialog, { type DeleteMode } from './WordTableDialog';
import {
  tableTabs,
  focusCell,
  cellGroup,
  check,
  replaceCells,
  currentTable,
  deleteCells,
  tableChange,
  type TableTarget,
} from './word-table';
import { officeArguments } from './word-equation-input';
import {
  fitWordScripts,
  observeWordScript,
  resizeWordCaret,
  toggleWordScript,
  type WordScript,
} from './word-script';
import { wordShortcut, wordKeyLabel, wordDocumentTarget } from './word-shortcuts';
import { wordFont } from '../data/word-defaults';
import { examplePaper } from '../../../../lib/code/format';
import { applyWordStyle, paragraphStyles } from './word-styles';
import { Tooltip } from 'radix-ui';
import WordRibbonStrip from './WordRibbonStrip';
import WordRibbonHeader from './WordRibbonHeader';
import type { AnswerProps } from './word-editor/types';
import ExamPageTools from './word-editor/ExamPageTools';
import { paperTabAt, practiceClickTab } from './word-editor/answer-hit';
import { AnswerTableBlocks } from './word-editor/answer-selection';
import { answerField, responseControlTab } from './problem-bank/response-controls';
import { ExamSection, RibbonExtension, type ExtraRibbonTab } from './word-editor/ribbon-extension';
import { useBlankEquation, type BlankCommands } from './word-editor/blank-equation';
import WordRibbonTip from './WordRibbonTip';
import {
  useContext,
  useImperativeHandle,
  useLayoutEffect,
  useEffectEvent,
  useEffect,
  useState,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { SuperDocInstance } from '@superdoc/react';
import type {
  BuiltInCommandId,
  SelectionTarget,
  ToolbarSnapshotSlice,
  ZoomSlice,
} from 'superdoc/ui';
import {
  CodeXml,
  Crop,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Pilcrow,
  Paintbrush,
  Subscript,
  Superscript,
  AArrowUp,
  AArrowDown,
  AlignVerticalSpaceAround,
  Eraser,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  ListTree,
  Pi,
  Redo2,
  Ruler,
  ScanLine,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import WordColorButton, { type WordColorCommand } from './WordColorButton';
import WordSearch from './WordSearch';
import WordStyles from './WordStyles';
import WordFontSelect, { fontSizes } from './WordFontSelect';
import { MIN_EXAM_ZOOM, MIN_ZOOM, MAX_ZOOM } from './word-zoom';
import WordEquation, { EquationHover, type EquationAnchor } from './WordEquation';
import WordInsertDialog, { type InsertKind } from './WordInsertDialog';
import {
  extendedEquationTarget,
  replaceAfterEquation,
  equationBoundary,
  type EquationFormat,
  equationAt,
  observeEquationFormats,
  equationFrame,
  selectedEquations,
  equationLineHeight,
  setEquationSpacing,
  formatEquation,
  resumeTextAfterEquation,
  documentCaretAtMath,
  equationLength,
  equationFontSize,
  equationPixels,
  paragraphContent,
  centerNewEquation,
  fractionSeparation,
  equationKey,
  readEquation,
} from './word-equation-edit';
import {
  equation,
  insertionPoint,
  insertEquationRows,
  insertWordContent,
  type WordInsert,
  removeEquation,
} from './word-insert';

import { useChoiceTools, type ChoiceEditor } from './WordChoice';
import { WordQuestionFrames } from './WordQuestionFrames';
const tabs = ['开始', '文件', '插入', '绘图', '布局', '视图'] as const;

function GridNavigation({
  instance,
  guard,
  canvas,
}: {
  instance: SuperDocInstance | null;
  guard: AnswerTableBlocks;
  canvas: RefObject<HTMLDivElement | null>;
}) {
  const [block, setBlock] = useState<string>();
  useLayoutEffect(() => {
    if (!instance) return;
    const sync = () => {
      const point = instance.ui.selection.getSnapshot().selectionTarget?.start;
      setBlock(point?.kind === 'text' ? point.blockId : undefined);
    };
    sync();
    return instance.ui.selection.observe(sync);
  }, [instance]);
  const { index, count } = guard.position(block);
  const cell = block ? guard.coordinate(block) : undefined;
  const row = cell?.rowIndex;
  const column = cell?.columnIndex;
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root || row === undefined || column === undefined) return;
    // A tall cell may be painted in more than one page fragment.
    const selector = '.ts-tchrome-cell[data-sd-cell-id$=".r' + row + '.c' + column + '"]';
    function highlight() {
      for (const el of root!.querySelectorAll(selector)) el.setAttribute('data-writing-cell', '');
    }
    highlight();
    const stop = instance?.ui.viewport.observe(highlight);
    return () => {
      stop?.();
      for (const el of root.querySelectorAll(selector)) el.removeAttribute('data-writing-cell');
    };
  }, [instance, canvas, row, column]);
  function move(action: 'next' | 'previous') {
    const target = guard.range(block, action);
    if (!instance || !target || !canvas.current) return;
    clearCellRange(instance, canvas.current);
    if (instance.ui.selection.apply(target).ok)
      instance.focus({ restoreSelection: true, preventScroll: true });
  }
  return (
    <div className="wr-commands wr-grid-nav" role="group" aria-label="作答格导航">
      <button
        type="button"
        aria-label="上一空"
        title="上一空 (Shift+Tab)"
        disabled={!instance || index <= 0}
        onClick={() => move('previous')}
      >
        <ChevronLeft />
      </button>
      <span aria-live="polite">
        {index < 0 ? '–' : index + 1} / {count}
      </span>
      <button
        type="button"
        aria-label="下一空"
        title="下一空 (Tab)"
        disabled={!instance || index + 1 >= count}
        onClick={() => move('next')}
      >
        <ChevronRight />
      </button>
    </div>
  );
}

export default function WordRibbon({
  notebook,
  choiceEditor,
  canvas,
  headerHost,
  handout,
  drawing,
  writing,
  onDraw,
  chooseDocx,
  pasteHistory,
  guides,
  onGuides,
  promptBlocks,
  fixedGrid,
  onCellTab,
  responseOnly,
  reviewing,
  blankCommands,
  instance: viewInstance,
  actions,
  renderSave,
  fileActions,
  viewActions,
  lesson,
  notice,
  changed,
}: {
  notebook?: Notebook;
  choiceEditor?: ChoiceEditor;
  canvas: RefObject<HTMLDivElement | null>;
  guides: boolean;
  onGuides: (next: boolean) => void;
  headerHost?: HTMLDivElement | null;
  handout?: AnswerProps['answer']['handout'];
  promptBlocks?: RefObject<Set<string>>;
  fixedGrid?: boolean;
  onCellTab?: RefObject<(() => void) | null>;
  responseOnly?: boolean;
  reviewing?: boolean;
  blankCommands?: RefObject<BlankCommands | null>;
  instance: SuperDocInstance | null;
  actions: ReactNode;
  renderSave?: (compact: boolean) => ReactNode;
  fileActions?: ReactNode;
  viewActions?: ReactNode;
  drawing?: ReactNode;
  writing: boolean;
  pasteHistory?: { action: 'undo' | 'redo'; run: (action: 'undo' | 'redo') => void };
  chooseDocx?: () => void;
  onDraw: (enabled: boolean) => void;
  lesson?: ReactNode;
  notice: (text: string) => void;
  changed: () => void;
}) {
  const extension = useContext(RibbonExtension);
  const section = useContext(ExamSection);
  // Choice, code and diagram controls own input. Do not bind Word's editing
  // commands or document shortcuts to their keyboard events.
  const instance = responseOnly ? null : viewInstance;
  const home = extension ? '试题' : responseOnly ? '视图' : '开始';
  const [expanded, setExpanded] = useState(true);
  const [normalTab, setNormalTab] = useState<(typeof tabs)[number] | ExtraRibbonTab>(home);
  const [textField, setTextField] = useState<ReturnType<typeof answerField>>();
  // Reviewing affects every mounted subquestion, including those off screen.
  // Do not restore an old editing tab when a different part becomes active.
  const practice = !!extension;
  const richGrid = !!(fixedGrid && handout);
  useLayoutEffect(() => {
    if (practice && (reviewing || section?.active === false)) {
      setNormalTab('试题');
      setTextField(undefined);
    }
  }, [practice, reviewing, section?.active]);
  const table = useWordTable(fixedGrid ? null : instance, promptBlocks);
  const [tableTab, setTableTab] = useState<(typeof tableTabs)[number] | null>(null);
  const picture = useWordPicture(canvas, instance, promptBlocks, notice, changed);
  const targetPicture = picture.selected ?? picture.side?.item;
  const choice = useChoiceTools(instance, canvas, choiceEditor, notice, table);
  const tab = notebook?.active
    ? '代码'
    : writing
      ? '绘图'
      : picture.selected && picture.open
        ? '图片格式'
        : table && tableTab
          ? tableTab
          : choice.active
            ? '题目'
            : normalTab;
  useEffect(() => {
    if (!table) setTableTab(null);
  }, [table]);
  const [formula, setFormula] = useState<{
    target: SelectionTarget;
    anchor: EquationAnchor | null;
    fontSize: number;
    format?: EquationFormat;
    source?: string;
    xml?: string;
  } | null>(null);
  const commitEquation = useRef<((select?: boolean) => Promise<boolean>) | null>(null);
  const blank = useBlankEquation(blankCommands, canvas, () => {
    setNormalTab('开始');
    setExpanded(true);
  });
  const editingEquation = formula ?? blank.draft;
  const movingSection = useRef(false);
  const finishSection = section?.active ? section.finish : handout?.finish;
  useLayoutEffect(() => {
    if (!finishSection || !editingEquation) return;
    finishSection.current = async () => {
      movingSection.current = true;
      try {
        return (await commitEquation.current?.()) ?? false;
      } finally {
        movingSection.current = false;
      }
    };
    return () => {
      finishSection.current = null;
    };
  }, [finishSection, editingEquation]);
  const markChanged = useEffectEvent(changed);
  const afterMath = useRef<SelectionTarget | null>(null);
  const hovered = useRef<HTMLElement | null>(null);
  const pendingCellClick = useRef<{ x: number; y: number; block: string; offset: string } | null>(
    null,
  );
  useEffect(() => {
    if (!instance || !formula) return;
    // A tab can stay mounted but become hidden, releasing focus to the
    // other document. Return to this draft without resetting its selection.
    const frame = requestAnimationFrame(() => {
      const root = canvas.current;
      if (root?.getClientRects().length && !root.querySelector('.we-surface :focus-within'))
        root
          .querySelector<HTMLElement>('.we-entry[data-state="edit"] math-field,.we-entry textarea')
          ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [instance, canvas, formula]);
  const sources = useRef(new Map<string, string>());
  const [dialog, setDialog] = useState<{
    kind: InsertKind;
    target: SelectionTarget;
    label?: string;
  } | null>(null);
  const [toolbar, setToolbar] = useState<ToolbarSnapshotSlice>();
  const [zoom, setZoom] = useState<ZoomSlice>();
  useEffect(() => instance?.ui.toolbar.observe(setToolbar), [instance]);
  useEffect(() => viewInstance?.ui.zoom.observe(setZoom), [viewInstance]);
  const states = toolbar?.commands;
  const codeFont = examplePaper.font;
  const codeActive = states?.['font-family']?.value === codeFont;
  const previousFont = useRef(wordFont as string);
  function answerLocked() {
    if (!instance || !promptBlocks) return false;
    const selection = instance.ui.selection.getSnapshot();
    return (
      selection.status !== 'ready' ||
      selectionLocked(selection.selectionTarget, promptBlocks.current, cellEndpoints(instance))
    );
  }
  useEffect(() => {
    if (instance && canvas.current)
      return observeEquationFormats(canvas.current, instance, wrapCellMath, (math, item) => {
        const key = equationKey(new XMLSerializer().serializeToString(item));
        paintEquation(math, item, sources.current.get(key));
      });
  }, [canvas, instance]);
  useEffect(() => {
    if (!instance || !toolbar?.copyFormatActive) return;
    const painter = instance.ui.formatPainter;
    const root = canvas.current;
    const pane = root?.closest<HTMLElement>('.word-pane');
    function start() {
      painter.setPointerSelecting(true);
    }
    function finish() {
      painter.setPointerSelecting(false);
      if (
        promptBlocks &&
        selectionLocked(instance?.ui.selection.getSnapshot().selectionTarget, promptBlocks.current)
      )
        return painter.cancel();
      void painter.notifyPointerUp();
    }
    function cancel(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      painter.cancel();
    }
    root?.addEventListener('pointerdown', start, true);
    root?.addEventListener('pointerup', finish);
    pane?.addEventListener('keydown', cancel, true);
    return () => {
      root?.removeEventListener('pointerdown', start, true);
      root?.removeEventListener('pointerup', finish);
      pane?.removeEventListener('keydown', cancel, true);
      painter.setPointerSelecting(false);
    };
  }, [canvas, instance, toolbar?.copyFormatActive, promptBlocks]);
  const scale = (zoom?.value || 100) / 100;
  useEffect(() => {
    const root = canvas.current;
    if (!instance || !root || formula || dialog) return;
    let request = 0;
    function select(event: MouseEvent | KeyboardEvent, clicked?: HTMLElement) {
      if (!root || !instance) return;
      const id = ++request;
      if (event.target instanceof Element && event.target.closest('.wq-layer')) return;
      let run: HTMLElement | null | undefined;
      let edge: 'start' | 'end' | undefined;
      let selectRun = false;
      if (event instanceof KeyboardEvent) {
        if (
          !['ArrowLeft', 'ArrowRight', 'Enter', 'Backspace', 'Delete'].includes(event.key) ||
          event.isComposing ||
          (event.shiftKey && !event.key.startsWith('Arrow')) ||
          event.metaKey ||
          event.altKey ||
          event.ctrlKey ||
          event.defaultPrevented
        )
          return;
        const caret = root.querySelector<HTMLElement>('[data-v2-local-selection-caret]');
        if (!caret) return;
        const hit = documentCaretAtMath(root, caret);
        if (event.key === 'Enter') {
          if (hit?.after?.hasAttribute('data-we-min-line')) {
            resumeTextAfterEquation(instance, hit.after);
          }
          return;
        }
        selectRun = event.shiftKey || event.key === 'Backspace' || event.key === 'Delete';
        if (selectRun && !instance.ui.selection.getSnapshot().empty) return;
        edge = event.key === 'ArrowRight' || event.key === 'Delete' ? 'start' : 'end';
        run = edge === 'start' ? hit?.before : hit?.after;
      } else {
        if (event.button !== 0 && event.type !== 'contextmenu') return;
        const overlay = event.target instanceof Element && event.target.closest('.we-hover');
        run = clicked ?? (overlay ? hovered.current : equationAt(event, root));
        if (!run && event.type === 'click' && event.detail === 1 && !event.shiftKey) {
          const para = nestedParagraphAt(root, event.clientX, event.clientY);
          if (!para) return;
          run = [...para.querySelectorAll<HTMLElement>('.sd-math')].find((item) => {
            const box = item.getBoundingClientRect();
            return (
              event.clientX >= box.left &&
              event.clientX <= box.right &&
              event.clientY >= box.top &&
              event.clientY <= box.bottom
            );
          });
          const blockId = para.dataset.blockId;
          const snap = instance.ui.selection.getSnapshot();
          const current = snap.selectionTarget?.end;
          if (
            !run &&
            blockId &&
            !promptBlocks?.current.has(blockId) &&
            snap.empty &&
            current?.kind === 'text' &&
            current.blockId !== blockId
          ) {
            const point = {
              ...current,
              blockId,
              offset: nestedTextOffset(para, event.clientX, event.clientY),
            };
            instance.ui.selection.apply({ kind: 'selection', start: point, end: point });
          }
        }
      }
      if (
        !run ||
        promptBlocks?.current.has(
          run.closest<HTMLElement>('[data-source-node-id]')?.dataset.sourceNodeId ?? '',
        )
      )
        return;
      const context = event.type === 'contextmenu';
      if (context || edge) {
        event.preventDefault();
        event.stopPropagation();
      }
      const cell = equationCell(run);
      const frame = equationFrame(root, run, cell);
      const fontSize = equationFontSize(scale, run);
      const anchor = {
        x: frame.left,
        y: frame.top,
        frame,
        inkWidth: run.getBoundingClientRect().width,
        printed: run.querySelector('math'),
        cell,
        fractionSeparation: fractionSeparation(run, fontSize * scale),
        context,
        edge,
        click:
          event instanceof MouseEvent && (context || event.detail > 0)
            ? { x: event.clientX, y: event.clientY }
            : undefined,
      };
      void readEquation(instance, run, sources.current)
        .then((edit) => {
          if (id !== request || selectionLocked(edit.target, promptBlocks?.current)) return;
          if (selectRun) {
            // At the body boundary select precisely the adjacent OMML run.
            // A second Delete then uses the normal document selection.
            const current = instance.ui.selection.getSnapshot();
            const at = current.selectionTarget?.end;
            const boundary = edge === 'start' ? edit.target.start : edit.target.end;
            if (
              current.empty &&
              at?.kind === 'text' &&
              boundary.kind === 'text' &&
              at.blockId === boundary.blockId &&
              at.offset === boundary.offset
            )
              instance.ui.selection.apply(edit.target);
            return;
          }
          if (!equation(officeArguments(edit.source)))
            return notice('暂不支持编辑这个公式，原式已保留');
          if (anchor.cell) instance.ui.selection.apply({ ...edit.target, end: edit.target.start });
          setFormula({ ...edit, anchor, fontSize });
        })
        .catch(() => {
          if (id === request) notice('无法读取这条公式，原式已保留');
        });
    }
    // The native text input applies a replacement at the preceding text
    // run when the selection starts immediately after an atomic equation.
    // Replace that specific range through the document API instead.
    async function replace(event: KeyboardEvent) {
      if (
        event.key.length !== 1 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.keyCode === 229 ||
        (event.target instanceof Element && event.target.closest('.wq-layer'))
      )
        return;
      const target = afterMath.current;
      afterMath.current = null;
      if (!instance || !target || !event.cancelable || event.isComposing) return;
      const doc = instance.activeEditor?.doc;
      const snap = instance.ui.selection.getSnapshot();
      const { start, end } = target;
      const actual = snap.selectionTarget;
      if (
        !doc ||
        snap.empty ||
        !actual ||
        start.kind !== 'text' ||
        end.kind !== 'text' ||
        actual.start.kind !== 'text' ||
        actual.end.kind !== 'text' ||
        start.blockId !== actual.start.blockId ||
        end.blockId !== actual.end.blockId ||
        start.offset !== actual.start.offset ||
        end.offset !== actual.end.offset ||
        selectionLocked(actual, promptBlocks?.current)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      const text = event.key;
      try {
        await replaceAfterEquation(instance, target, text);
        const pos = { ...start, offset: start.offset + text.length };
        instance.ui.selection.apply({ kind: 'selection', start: pos, end: pos });
        markChanged();
      } catch {
        notice('未能替换选中文字，请重新输入。');
      }
    }
    // The draft surface takes the original click. Re-resolve its destination
    // after a write, since pagination can replace the entire cell DOM.
    const pending = pendingCellClick.current;
    pendingCellClick.current = null;
    if (pending) {
      const next = root.querySelector<HTMLElement>(
        '[data-block-id="' +
          CSS.escape(pending.block) +
          '"] .sd-math[data-pm-start="' +
          CSS.escape(pending.offset) +
          '"]',
      );
      if (next)
        select(
          new MouseEvent('click', { clientX: pending.x, clientY: pending.y, detail: 1 }),
          next,
        );
    }
    root.addEventListener('keydown', replace, true);
    root.addEventListener('keydown', select, true);
    root.addEventListener('click', select, true);
    root.addEventListener('contextmenu', select, true);
    return () => {
      request++;
      root.removeEventListener('keydown', replace, true);
      root.removeEventListener('keydown', select, true);
      root.removeEventListener('click', select, true);
      root.removeEventListener('contextmenu', select, true);
    };
  }, [canvas, instance, formula, dialog, notice, scale, promptBlocks]);
  const tableActions = useRef<TableActions>(null);
  const context = useWordContext(canvas, formula || dialog ? null : instance, promptBlocks);
  const [colors, setColors] = useState({ 'text-color': '#DC3030', 'highlight-color': 'yellow' });
  function colorButton(id: WordColorCommand) {
    return (
      <WordColorButton
        command={id}
        value={colors[id]}
        disabled={!instance}
        apply={(value, name) => {
          setColors((prev) => ({ ...prev, [id]: value }));
          if (states?.[id]?.enabled === false) {
            notice(
              '已选' +
                name +
                '，选中文字后点击' +
                (id === 'text-color' ? '字体颜色' : '高亮') +
                '图标应用',
            );
            return;
          }
          void run(id, value);
        }}
      />
    );
  }
  const [mathSize, setMathSize] = useState<number>();
  const resizing = useRef(false);
  useEffect(() => {
    const root = canvas.current;
    if (!instance || !root) return;
    const update = () => {
      const snap = instance.ui.selection.getSnapshot();
      const eq = snap.empty
        ? undefined
        : selectedEquations(root, snap.selectionTarget, promptBlocks?.current)[0];
      setMathSize(eq?.single ? eq.size : undefined);
    };
    return instance.ui.selection.observe(update);
  }, [instance, canvas, promptBlocks]);
  async function resizeSelection(
    id: 'font-size' | 'grow-font' | 'shrink-font',
    value?: string | number,
  ) {
    const doc = instance?.activeEditor?.doc;
    const snapshot = instance?.ui.selection.getSnapshot();
    const selection = snapshot?.selectionTarget;
    if (!instance || !doc || !snapshot || snapshot.empty || !canvas.current) return false;
    const root = canvas.current;
    let cells: Set<Element> | undefined;
    const capture = !selection ? instance.ui.selection.capture() : null;
    if (!selection) {
      if (!table) return false;
      const current = (await instance.ui.tables.getContextAsync()).tableSelection;
      if (current?.selectionMode !== 'cells' || current.tableId !== table.id) return false;
      const ids = new Set(current.cells.map((c) => c.nodeId));
      cells = new Set<Element>();
      for (const cell of (await doc.tables.getCells({ nodeId: table.id })).cells) {
        if (!ids.has(cell.nodeId) || !cell.firstParagraphNodeId) continue;
        const owner = root
          .querySelector('[data-block-id="' + CSS.escape(cell.firstParagraphNodeId) + '"]')
          ?.closest('.ts-tchrome-cell,td');
        if (owner) cells.add(owner);
      }
    }
    const equations = selectedEquations(root, selection, promptBlocks?.current, cells);
    if (!equations.length) return false;
    if (resizing.current) return true;
    resizing.current = true;
    try {
      const changes = equations.map((eq) => {
        const size =
          id === 'font-size'
            ? Number(value)
            : id === 'grow-font'
              ? (fontSizes.find((n) => n > eq.size) ?? eq.size + 1)
              : ([...fontSizes].reverse().find((n) => n < eq.size) ?? Math.max(1, eq.size - 1));
        // Capture the cell before changing text formatting, which can remount the page.
        return {
          ...eq,
          size,
          inCell: !!eq.printed.closest('.ts-tchrome-cell,td'),
          room: eq.printed.closest('[data-we-display]')
            ? (eq.printed.closest('.ts-line')?.clientWidth ?? 0) - 2
            : 0,
          line: equationLineHeight(eq.printed, size, null),
        };
      });
      await cellGroup(doc, async () => {
        if (!changes[0].single) {
          // The SDK's relative font commands cannot infer a size across OMML.
          // Apply the same explicit step to the text in a mixed selection.
          const ok = await instance.ui.toolbar.executeAsync('font-size', changes[0].size);
          if (!ok || (typeof ok !== 'boolean' && !ok.success)) throw new Error();
        }
        const lines = new Map<string, number>();
        for (const { target, size, line, inCell, room } of changes) {
          const { fragment } = await doc.selection.extractOoxml({ at: target });
          if (!/^<m:oMath[ >]/.test(fragment.xml.trim())) throw new Error();
          const omml = formatEquation(fragment.xml, { size });
          await insertWordContent(instance, target, {
            kind: 'formula',
            omml,
            originalXml: fragment.xml,
            inCell,
          });
          if (target.start.kind === 'text') {
            const block = target.start.blockId;
            const height =
              inCell && room > 0
                ? measureCellMath(
                    new DOMParser().parseFromString(omml, 'application/xml').documentElement,
                    room,
                    size,
                  )
                : 0;
            lines.set(
              block,
              Math.max(
                lines.get(block) ?? 0,
                height ? Math.ceil((Math.max((size * 4) / 3, height) + 9) * 15) : line,
              ),
            );
          }
        }
        for (const [block, line] of lines) await setEquationSpacing(instance, block, line);
      });
      changed();
      // Formatting does not change the text offsets. Omit the pre-edit revision token.
      if (capture) instance.ui.selection.restore(capture);
      else if (selection)
        instance.ui.selection.apply({
          kind: 'selection',
          start: selection.start,
          end: selection.end,
          story: selection.story,
        });
      instance.focus({ restoreSelection: true, preventScroll: true });
      if (changes[0].single) setMathSize(changes[0].size);
    } finally {
      resizing.current = false;
    }
    return true;
  }

  async function run(id: BuiltInCommandId, value?: string | number) {
    if (!instance) return;
    try {
      if (id === 'font-size' || id === 'grow-font' || id === 'shrink-font') {
        if (answerLocked()) return notice('题面只读，请在下方作答。');
        if (await resizeSelection(id, value)) return;
        if (
          editingScript &&
          (await resizeWordCaret(
            instance,
            (points) => {
              const pt = points ?? parseFloat(String(states?.['font-size']?.value));
              if (id === 'font-size') return Number(value);
              return id === 'grow-font'
                ? (fontSizes.find((n) => n > pt) ?? Math.min(1638, pt + 1))
                : ([...fontSizes].reverse().find((n) => n < pt) ?? Math.max(1, pt - 1));
            },
            promptBlocks?.current,
          ))
        )
          return;
      }
      if (!['undo', 'redo', 'ruler', 'formatting-marks'].includes(id) && answerLocked())
        return notice('题面只读，请在下方作答。');
      const result = await instance.ui.toolbar.executeAsync(id, value);
      if (!result || (typeof result !== 'boolean' && !result.success)) throw new Error();
      instance.focus();
    } catch {
      notice('此处无法应用，请先选中正文再试。');
    }
  }

  // The pointer painter applies as soon as the user drags. Keyboard copy
  // must wait for an explicit paste, without touching the system clipboard.
  const copiedFormat = useRef<ReturnType<typeof readTextFormat> | null>(null);
  async function readTextFormat() {
    const doc = instance?.activeEditor?.doc;
    if (!doc) throw new Error();
    const keys = [
      'bold',
      'italic',
      'strike',
      'underline',
      'color',
      'highlight',
      'fontFamily',
      'fontSize',
      'vertAlign',
      'caps',
      'smallCaps',
    ] as const;
    const { properties } = await doc.format.readSelection({ selection: 'current', keys });
    return Object.fromEntries(
      keys.flatMap((key) => {
        const property = properties[key];
        return property?.state === 'uniform' ? [[key, property.value]] : [];
      }),
    );
  }
  async function transferFormat(copy: boolean) {
    const doc = instance?.activeEditor?.doc;
    const selection = instance?.ui.selection.getSnapshot();
    if (!doc || !instance || !selection?.selectionTarget) return;
    try {
      if (copy) {
        copiedFormat.current = readTextFormat();
        await copiedFormat.current;
        return;
      }
      if (!copiedFormat.current) return notice('请先复制文字格式。');
      if (selection.empty) return notice('请先选中要应用格式的文字。');
      const inline = await copiedFormat.current;
      const result = await doc.format.apply(
        { target: selection.selectionTarget, inline },
        { changeMode: 'direct' },
      );
      if (!result.success) throw new Error();
      instance.focus();
    } catch {
      if (copy) copiedFormat.current = null;
      notice('请在正文中选择文字后重试。');
    }
  }
  useEffect(() => {
    if (instance && canvas.current) return fitWordScripts(canvas.current);
  }, [instance, canvas]);
  const editingScript = !formula && !writing;
  const [script, setScript] = useState<WordScript>();
  const [caretSize, setCaretSize] = useState<number>();
  useEffect(() => {
    if (!instance || !canvas.current || !editingScript) return;
    return observeWordScript(
      instance,
      canvas.current,
      (position, points) => {
        setScript(position);
        setCaretSize(points);
      },
      promptBlocks?.current,
      () => notice('此处无法应用输入格式，请检查插入位置。'),
    );
  }, [canvas, instance, editingScript, promptBlocks, notice]);

  async function toggleInline(position: WordScript | 'caps' | 'smallCaps' | 'double') {
    if (answerLocked()) return notice('题面只读，请在下方作答。');
    const doc = instance?.activeEditor?.doc;
    if (!instance || !doc) return notice('请先点击要编辑的位置。');
    try {
      if (position === 'superscript' || position === 'subscript') {
        if (!(await toggleWordScript(instance, position, promptBlocks?.current)))
          notice('请先点击可编辑的文字位置。');
        return;
      }
      const selection = instance.ui.selection.getSnapshot();
      const target = selection.selectionTarget;
      if (!target || selection.empty) return notice('请先选中要设置格式的文字');
      const key = position === 'double' ? 'underline' : position;
      const { properties } = await doc.format.readSelection({ target, keys: [key] });
      const current = properties[key];
      const value = current?.state === 'uniform' ? current.value : undefined;
      let inline;
      if (position === 'double') {
        const active =
          !!value && typeof value === 'object' && 'style' in value && value.style === 'double';
        inline = { underline: active ? false : { style: 'double' } };
      } else {
        inline = { [position]: value !== true };
      }
      const result = await doc.format.apply({ target, inline }, { changeMode: 'direct' });
      if (!result.success) throw new Error();
      instance.focus();
    } catch {
      notice('无法设置文字格式，请重新选择文字。');
    }
  }

  function command(
    id: BuiltInCommandId,
    title: string,
    Icon: LucideIcon,
    value?: string,
    showLabel = tab === '布局',
  ) {
    const state = states?.[id];
    const paste =
      pasteHistory?.action === id && state?.enabled === false ? pasteHistory : undefined;
    return (
      <WordRibbonTip
        label={
          state?.reason === 'range-selection-required'
            ? title + '（请先选中文字）'
            : wordKeyLabel(title, id, value)
        }
      >
        <button
          type="button"
          aria-label={title}
          aria-pressed={
            id === 'copy-format'
              ? toolbar?.copyFormatActive
              : value !== undefined
                ? state?.value === value
                : id === 'formatting-marks'
                  ? !!state?.active
                  : state?.active || undefined
          }
          disabled={
            !instance ||
            (!paste &&
              state?.enabled === false &&
              !((id === 'grow-font' || id === 'shrink-font') && mathSize))
          }
          onClick={() => (paste ? paste.run(paste.action) : void run(id, value))}
        >
          <Icon />
          {showLabel && title}
        </button>
      </WordRibbonTip>
    );
  }
  function font(id: 'font-family' | 'font-size', title: string) {
    const active =
      id === 'font-size'
        ? (mathSize ?? (editingScript ? caretSize : undefined) ?? states?.[id]?.value)
        : states?.[id]?.value;
    const current =
      typeof active === 'string' || typeof active === 'number'
        ? String(active).replace(/pt$/, '')
        : '';
    return (
      <WordFontSelect
        id={id}
        title={title}
        value={current}
        disabled={
          !instance || (states?.[id]?.enabled === false && !(id === 'font-size' && mathSize))
        }
        onChange={(value) => void run(id, id === 'font-size' ? Number(value) : value)}
      />
    );
  }
  function openInsert(kind: InsertKind | 'formula', source?: string) {
    if (!instance || (fixedGrid && kind !== 'formula' && !(richGrid && kind === 'image'))) return;
    const selection = instance.ui.selection.getSnapshot();
    const target = insertionPoint(selection.selectionTarget);
    if (
      selectionLocked(
        selection.selectionTarget,
        promptBlocks?.current,
        fixedGrid ? cellEndpoints(instance) : undefined,
      )
    )
      return notice(fixedGrid ? '请在作答单元格内插入内容。' : '请在题目下方的答题区插入内容。');
    if (!target || selection.status !== 'ready') return notice('请先在正文中点击要插入的位置');
    if (kind === 'formula') {
      const root = canvas.current;
      let caret: { left: number; top: number } | null | undefined =
        instance.ui.selection.getAnchorRect({ placement: 'end' });
      const block = target.end.kind === 'text' ? target.end.blockId : undefined;
      const fragments =
        root && block
          ? [
              ...root.querySelectorAll<HTMLElement>(
                '.ts-para[data-source-node-id="' + CSS.escape(block) + '"]',
              ),
            ]
          : [];
      const y = (caret?.top ?? 0) + 3;
      let paragraph =
        fragments.find((el) => {
          const box = el.getBoundingClientRect();
          return box.top <= y && box.bottom >= y;
        }) ?? fragments[0];
      let insertion = target;
      if (
        root &&
        caret &&
        target.end.kind === 'text' &&
        (!paragraph || (paragraph.closest('.ts-table-origins') && !equationCell(paragraph)))
      ) {
        const owner = continuationOwner(root, caret.left, y);
        const blockId = owner?.dataset.blockId;
        if (!owner && paragraph) return notice('请在合并单元格的内容处插入公式。');
        if (owner && blockId) {
          if (promptBlocks?.current.has(blockId)) return notice('请在题目下方的答题区插入内容。');
          const point = { ...target.end, blockId, offset: 0 };
          insertion = { ...target, start: point, end: point };
          instance.ui.selection.apply(insertion);
          paragraph = owner;
          owner.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          caret = (owner.querySelector('.ts-line') ?? owner).getBoundingClientRect();
        }
      }
      const bounds = root?.getBoundingClientRect();
      const anchor =
        caret && bounds
          ? {
              x: caret.left - bounds.left,
              y: caret.top - bounds.top,
              paragraph,
              // Focusing the editor can scroll a nested table before its
              // first layout. Keep the line itself, not just its old Y.
              line:
                paragraph &&
                [...paragraph.querySelectorAll<HTMLElement>('.ts-line')].find((line) => {
                  const box = line.getBoundingClientRect();
                  return box.top <= caret.top + 3 && box.bottom >= caret.top + 3;
                }),
              cell: equationCell(paragraph),
            }
          : null;
      const pt = parseFloat(String(states?.['font-size']?.value ?? '10'));
      const size = Number.isFinite(pt) && pt > 0 ? pt : 10;
      setFormula({
        target: insertion,
        anchor,
        source,
        fontSize: equationPixels(size),
        format: { size },
      });
    } else if (kind === 'link' && !selection.empty && selection.selectionTarget) {
      const { start, end } = selection.selectionTarget;
      if (start.kind !== 'text' || end.kind !== 'text' || start.blockId !== end.blockId)
        return notice('请选择同一段落中的文字。');
      setDialog({ kind, target: selection.selectionTarget, label: selection.quotedText });
    } else setDialog({ kind, target });
  }
  async function createTable(
    target: SelectionTarget,
    item: Extract<WordInsert, { kind: 'table' }>,
  ) {
    const doc = instance?.activeEditor?.doc;
    const point = target.end;
    if (!doc || !instance || point.kind !== 'text') throw Error();
    await choice.extendLast(point.blockId);
    const atStart =
      point.offset === 0 &&
      choiceEditor?.rows.some(
        (q) =>
          q.stem === point.blockId ||
          q.after === point.blockId ||
          optionsOf(q).includes(point.blockId),
      );
    if (!atStart && !item.fit) return insertWordContent(instance, target, item);
    return cellGroup(doc, async () => {
      const options = { changeMode: 'direct' } as const;
      let nodeId: string | undefined;
      if (atStart) {
        // At offset zero SuperDoc normally places a table BEFORE the paragraph.
        // Keep the question boundary above the table and the original text below.
        const anchor = { kind: 'block', nodeType: 'paragraph', nodeId: point.blockId } as const;
        check(await doc.blocks.split({ target: anchor, offset: 0 }, options));
        const result = await doc.create.table(
          { at: { kind: 'after', target: anchor }, rows: item.rows, columns: item.columns },
          options,
        );
        if (result.success) nodeId = result.table?.nodeId;
      } else nodeId = await insertWordContent(instance, target, item);
      if (!nodeId) throw new Error('表格插入失败');
      if (item.fit) check(await doc.tables.setLayout({ nodeId, autoFitMode: item.fit }, options));
      if (item.fit === 'fixedWidth' && item.widthCm) {
        const widthPt = (item.widthCm * 72) / 2.54;
        for (let columnIndex = 0; columnIndex < item.columns; columnIndex++)
          check(await doc.tables.setColumnWidth({ nodeId, columnIndex, widthPt }, options));
      }
      return nodeId;
    });
  }
  async function insertGrid(rows: number, columns: number) {
    if (!instance) return;
    const target = insertionPoint(instance.ui.selection.getSnapshot().selectionTarget);
    if (!target || target.end.kind !== 'text' || answerLocked())
      return notice('请先在可编辑正文中放置光标。');
    try {
      const id = await createTable(target, { kind: 'table', rows, columns });
      changed();
      if (id) setTableTab('表格设计');
      if (id) await focusCell(instance, id).catch(() => undefined);
      instance.focus();
    } catch {
      notice('无法在此处插入表格。');
    }
  }
  async function convertText() {
    const selection = instance?.ui.selection.getSnapshot();
    const target = selection?.selectionTarget;
    const doc = instance?.activeEditor?.doc;
    if (
      !instance ||
      !doc ||
      !selection ||
      selection.empty ||
      !target ||
      !insertionPoint(target) ||
      table ||
      promptBlocks?.current.size
    )
      return;
    try {
      const result = await doc.tables.convertFromText(
        {
          target,
          delimiter: selection.quotedText.includes('\t')
            ? 'tab'
            : selection.quotedText.includes(',')
              ? 'comma'
              : 'paragraph',
          inferColumns: true,
        },
        { changeMode: 'direct' },
      );
      if (!result.success) throw new Error();
      changed();
      setTableTab('表格设计');
    } catch {
      notice('请选择用制表符、逗号或段落分隔的正文。');
    } finally {
      instance.focus();
    }
  }
  const codeButton = notebook && (
    <button
      type="button"
      disabled={!instance || !!notebook.busy || (!choice.q && !!table)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={async () => {
        try {
          const before = await choice.beforeCode();
          await notebook.add(before);
        } catch {
          notice('无法在此处插入代码块。');
        }
      }}
    >
      <i>
        <CodeXml className="wib-icon" />
      </i>
      代码块
    </button>
  );
  function insert(kind: InsertKind | 'formula', title: string, Icon: LucideIcon) {
    if (fixedGrid && kind !== 'formula' && !(richGrid && kind === 'image')) return null;
    if (kind === 'table')
      return (
        <TableGrid
          large={tab === '插入' || tab === '题目'}
          canConvert={() =>
            !!instance &&
            !table &&
            !choice.q &&
            !promptBlocks?.current.size &&
            !instance.ui.selection.getSnapshot().empty
          }
          convert={convertText}
          disabled={!instance}
          insert={insertGrid}
          custom={() => openInsert('table')}
        />
      );
    return (
      <button
        type="button"
        title={wordKeyLabel(title, kind)}
        aria-label={title}
        aria-haspopup={kind === 'formula' ? undefined : 'dialog'}
        disabled={!instance && !(kind === 'formula' && blank.available)}
        onClick={() => (kind === 'formula' && blank.available ? blank.open() : openInsert(kind))}
      >
        {tab === '题目' ? (
          <i>
            <Icon className="wib-icon" />
          </i>
        ) : (
          <Icon />
        )}
        {title}
      </button>
    );
  }
  async function listLevel(level: number) {
    const lists = instance?.activeEditor?.doc?.lists;
    const selection = instance?.ui.selection.getSnapshot();
    const point = selection?.selectionTarget?.end;
    if (
      !lists ||
      !instance ||
      selection?.status !== 'ready' ||
      point?.kind !== 'text' ||
      selectionLocked(selection.selectionTarget, promptBlocks?.current)
    )
      return notice('请先在要编号的段落中放置光标。');
    const target = { kind: 'block', nodeType: 'paragraph', nodeId: point.blockId } as const;
    try {
      const state = await lists.getState({ target });
      if (!state.success) throw new Error();
      const result = state.isListItem
        ? await lists.setLevel({ target: { ...target, nodeType: 'listItem' }, level })
        : await lists.apply({ target, seed: 'ordered', ilvl: level });
      if (!result.success) throw new Error();
      instance.focus();
    } catch {
      notice('无法更改当前段落的列表级别。');
    }
  }
  const layout = tab === '布局';
  const lists = (
    <div className={layout ? 'wr-commands' : 'wr-group wr-lists'}>
      {command('bullet-list', '项目符号', List)}
      {command('numbered-list', '编号', ListOrdered)}
      <div className="wr-select wr-spacing">
        <ListTree />
        {layout && <span>多级列表</span>}
        <WordRibbonTip label="多级列表">
          <select
            aria-label="多级列表"
            disabled={!instance}
            value=""
            onChange={(e) => void listLevel(Number(e.target.value))}
          >
            <option disabled value="">
              多级列表
            </option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => (
              <option key={level} value={level - 1}>
                第 {level} 级
              </option>
            ))}
          </select>
        </WordRibbonTip>
        <ChevronDown size={13} />
      </div>
    </div>
  );
  const alignment = (
    <div className={layout ? 'wr-commands' : 'wr-group'}>
      {command('text-align', '左对齐', AlignLeft, 'left')}
      {command('text-align', '居中', AlignCenter, 'center')}
      {command('text-align', '右对齐', AlignRight, 'right')}
      {command('text-align', '两端对齐', AlignJustify, 'justify')}
    </div>
  );
  const indentation = (
    <>
      {command('indent-decrease', '减少缩进', IndentDecrease)}
      {command('indent-increase', '增加缩进', IndentIncrease)}
    </>
  );
  const spacing = (
    <div className="wr-select wr-spacing">
      <AlignVerticalSpaceAround />
      {layout && <span>行距</span>}
      <WordRibbonTip label="行距">
        <select
          aria-label="行距"
          value=""
          disabled={!instance || states?.['line-height']?.enabled === false}
          onChange={(e) => void run('line-height', Number(e.target.value))}
        >
          <option value="" disabled>
            行距
          </option>
          {[1, 1.15, 1.5, 2].map((value) => (
            <option key={value} value={value}>
              {value} 倍行距
            </option>
          ))}
        </select>
      </WordRibbonTip>
      <ChevronDown size={13} />
    </div>
  );
  const activeTab = editingEquation ? '公式' : tab;
  const tabList = useRef<HTMLDivElement>(null);
  const fieldTools = !reviewing && (extension?.inlineBlanks || !!blank.selection);
  const navigation =
    fieldTools && blank.selection ? { ...blank.selection, focus: blank.focus } : textField;
  const responseHome = !reviewing && (extension?.responseHome || fieldTools || !!textField);
  const visibleTabs = [
    ...(extension ? ['试题' as const] : []),
    ...tabs.filter(
      (name) =>
        (!practice || name !== '视图') &&
        (!responseOnly ||
          (responseHome && name === '开始') ||
          name === '视图' ||
          name === '文件') &&
        (!fixedGrid || (name !== '绘图' && name !== '布局')) &&
        (name !== '文件' || renderSave || fileActions || extension?.file),
    ),
    ...(extension?.tabs.filter((name) => name !== '试题') ?? []),
    ...(!fixedGrid && (table || formula?.anchor?.cell) ? tableTabs : []),
    ...(notebook?.current ? ['代码' as const] : []),
    ...(choice.q ? ['题目' as const] : []),
    ...(editingEquation ? ['公式' as const] : picture.selected ? ['图片格式' as const] : []),
  ];
  function selectTab(name: (typeof visibleTabs)[number]) {
    if (name === '公式') {
      canvas.current
        ?.querySelector<HTMLElement>('.we-entry textarea, .we-content:not([hidden]) math-field')
        ?.focus();
      return;
    }
    notebook?.activate(name === '代码');
    if (name === '代码') {
      setExpanded(true);
      return;
    }
    choice.activate(name === '题目');
    picture.setOpen(name === '图片格式');
    if (name === '题目') {
      setTableTab(null);
      if (writing) onDraw(false);
      setExpanded(true);
      return;
    }
    if (name === '图片格式') {
      setExpanded(true);
      return;
    }
    if (name === '绘图') {
      setExpanded(true);
      if (!writing) onDraw(true);
      return;
    }
    if (writing) onDraw(false);
    if (name === '表格设计' || name === '表格布局') setTableTab(name);
    else {
      setNormalTab(name);
      setTableTab(null);
    }
    setExpanded(true);
  }
  useImperativeHandle(practice && !reviewing ? onCellTab : null, () => () => selectTab('开始'));
  function followResponse(next: '开始' | '试题' | undefined, target: EventTarget | null) {
    if (!next) return;
    if (
      responseOnly &&
      !reviewing &&
      !fieldTools &&
      next === '开始' &&
      target !== textField?.element
    )
      setTextField(answerField(target, !!extension?.responseHome));
    if (next !== tab) selectTab(reviewing ? '试题' : next);
  }
  const followPracticeClick = useEffectEvent((event: MouseEvent) => {
    if (!viewInstance || !canvas.current || !promptBlocks || editingEquation || dialog) return;
    const next = practiceClickTab(
      canvas.current,
      event,
      viewInstance,
      promptBlocks.current,
      !!responseOnly,
    );
    followResponse(next, event.target);
  });
  const followPracticeFocus = useEffectEvent((event: FocusEvent | KeyboardEvent) => {
    const target = event.target;
    if (editingEquation || dialog || !(target instanceof Element)) return;
    if (target.closest('.word-scratch-layer')) {
      if (event.type === 'focusin') followResponse('试题', target);
      return;
    }
    // Word focuses a hidden input on mount. Only real response controls
    // should follow Tab focus, or a caret moving across protected code.
    if (!responseOnly || !target.closest('.word-response-body')) return;
    if (event.type === 'keyup' && !target.closest('.code-answer-input')) return;
    followResponse(responseControlTab(target), target);
  });
  useEffect(() => {
    const root = canvas.current;
    if (!practice || !root || !viewInstance) return;
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    root.addEventListener('click', followPracticeClick, options);
    root.addEventListener('focusin', followPracticeFocus, options);
    root.addEventListener('keyup', followPracticeFocus, options);
    return () => events.abort();
  }, [practice, canvas, viewInstance]);
  const header = (
    <WordRibbonHeader
      tabList={tabList}
      tabs={
        handout
          ? visibleTabs.filter(
              (name) =>
                name === '开始' ||
                name === '公式' ||
                name === '图片格式' ||
                name === '表格设计' ||
                name === '表格布局',
            )
          : visibleTabs
      }
      contextual={handout ? '开始' : undefined}
      homeLabel={richGrid ? '表格填空' : undefined}
      active={activeTab}
      practice={!!extension}
      expanded={extension ? expanded || !!editingEquation : undefined}
      select={(name) => {
        selectTab(name);
        if (name === '开始' && responseOnly && fieldTools) blank.focus();
      }}
      onClickCapture={(event) => {
        if (!editingEquation || !(event.target instanceof Element)) return;
        const button = event.target.closest('button');
        if (!button || button.hasAttribute('data-equation-tab')) return;
        // Keep the shared header mounted. Finish the draft before reading the
        // document for save/export or switching to a different ribbon tab.
        event.preventDefault();
        event.stopPropagation();
        void commitEquation.current?.(button.textContent === '开始').then((ok) => {
          if (ok)
            requestAnimationFrame(() => {
              if (button.isConnected) button.click();
            });
        });
      }}
    >
      {!handout && viewInstance && (
        <WordSearch instance={viewInstance} canvas={canvas} replaceable={!promptBlocks} />
      )}
      {tab === '插入' && !formula && lesson}
      {actions}
      {!handout && viewActions}
      {extension?.fold(expanded || !!editingEquation, () => setExpanded(!expanded))}
    </WordRibbonHeader>
  );
  const pct = Math.round(zoom?.value || 100);
  const minZoom = extension && promptBlocks ? MIN_EXAM_ZOOM : MIN_ZOOM;
  const sliderFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(sliderFrame.current), [viewInstance]);
  const [deleting, setDeleting] = useState<TableTarget>();
  async function confirmDelete(mode: DeleteMode) {
    setDeleting(undefined);
    const doc = instance?.activeEditor?.doc;
    if (!doc || !instance || !deleting) return;
    try {
      const current = currentTable(
        await instance.ui.tables.getContextAsync(),
        promptBlocks?.current,
      );
      if (JSON.stringify(current) !== JSON.stringify(deleting)) throw new Error();
      if (canvas.current) clearCellRange(instance, canvas.current);
      const moved = await tableChange(doc, () => deleteCells(doc, deleting, mode));
      changed();
      await focusCell(
        instance,
        moved ?? deleting.id,
        deleting.start.rowIndex,
        deleting.start.columnIndex,
      ).catch(() => undefined);
    } catch {
      notice('无法删除所选单元格，请检查选区。');
    } finally {
      instance.focus({ preventScroll: true, restoreSelection: true });
    }
  }
  const onShortcut = useEffectEvent(async (event: KeyboardEvent) => {
    if (!instance || formula || dialog || !wordDocumentTarget(event.target)) return;
    if (
      !fixedGrid &&
      event.shiftKey &&
      !event.altKey &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.isComposing &&
      event.key.startsWith('Arrow') &&
      canvas.current &&
      extendCellRange(instance, canvas.current, event.key, promptBlocks?.current)
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const shortcut = wordShortcut(event);
    if (!shortcut) return;
    const [action, value] = shortcut;
    // Search owns the query, replacement permissions and focus.
    if (action === 'find' || action === 'replace' || action === 'next' || action === 'previous')
      return;
    event.preventDefault();
    event.stopPropagation();
    if (action === 'zoom') {
      instance.setZoom(value === 0 ? 100 : Math.min(MAX_ZOOM, Math.max(minZoom, pct + value)));
      return;
    }
    if (
      event.repeat &&
      !['point', 'grow-font', 'shrink-font', 'indent-increase', 'indent-decrease'].includes(action)
    )
      return;
    if (action === 'ribbon') return setExpanded((open) => !open);
    const selection = instance.ui.selection.getSnapshot();
    const target = selection.selectionTarget;
    if (selectionLocked(target, promptBlocks?.current))
      return notice('请先在题目下方的答题区编辑。');
    switch (action) {
      case 'copy-inline':
      case 'paste-inline':
        return transferFormat(action === 'copy-inline');
      case 'link':
      case 'formula':
        return openInsert(action);
      case 'superscript':
      case 'subscript':
      case 'caps':
      case 'smallCaps':
      case 'double':
        return toggleInline(action);
      case 'point': {
        const size =
          mathSize ??
          (selection.empty ? caretSize : undefined) ??
          (target && canvas.current && !selection.empty
            ? selectedEquations(canvas.current, target, promptBlocks?.current)[0]?.size
            : undefined) ??
          parseFloat(String(states?.['font-size']?.value));
        if (!Number.isFinite(size)) return run(value > 0 ? 'grow-font' : 'shrink-font');
        return run('font-size', Math.max(1, Math.min(1638, size + value)));
      }
      case 'style': {
        try {
          const catalog = await instance.activeEditor?.doc?.styles.getCatalog({
            includeHidden: true,
          });
          if (!catalog) throw new Error();
          await applyWordStyle(
            instance,
            paragraphStyles(catalog.styles)[value],
            wordFont,
            answerLocked,
          );
        } catch {
          notice('无法应用段落样式，请在正文中重试。');
        }
        return;
      }
      default:
        return run(action, value);
    }
  });
  useEffect(() => {
    const root = canvas.current;
    if (!root || !instance) return;

    const reset = () => clearCellRange(instance, root);
    let composition: ReturnType<typeof cellEndpoints>;
    let committed: string | undefined;
    function handle(
      event: Event,
      text: string,
      action: 'write' | 'delete' | 'paste' | 'compose' = 'write',
    ) {
      if (!instance || !wordDocumentTarget(event.target)) return false;
      const range = cellEndpoints(instance);
      if (!range) {
        reset();
        return false;
      }
      event.stopImmediatePropagation();
      if (action === 'compose') {
        composition = range;
        committed = undefined;
        return true;
      }
      event.preventDefault();
      void (async () => {
        const target = currentTable(
          await instance.ui.tables.getContextAsync(),
          promptBlocks?.current,
        );
        if (
          !target ||
          (range.start.blockId !== range.end.blockId && !target.merge) ||
          (target.cells.length > 1 && !target.merge)
        )
          throw new Error();
        if (target.cells.length === 1) {
          const current = instance.ui.selection.getSnapshot().selectionTarget?.end;
          if (current?.kind !== 'text' || current.blockId !== range.start.blockId)
            throw new Error();
        }
        if (action === 'delete') return setDeleting(target);
        reset();
        await replaceCells(instance, target, text, action === 'paste');
        changed();
      })().catch(() => notice('无法确认所选单元格，请重新选择。'));
      return true;
    }
    function keyDown(event: KeyboardEvent) {
      if (composition) {
        // Let the IME consume candidate-navigation keys without running table shortcuts.
        event.stopImmediatePropagation();
        return;
      }
      if (event.isComposing || event.keyCode === 229) return;
      if (event.metaKey || event.ctrlKey) {
        if (/^(a|z|y|Arrow.*)$/i.test(event.key)) reset();
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === 'Backspace' && handle(event, '', 'delete')) return;
        if (
          event.key === 'Delete' &&
          root?.querySelector('[data-wt-selected]') &&
          handle(event, '')
        )
          return;
        if (event.key.length === 1 && handle(event, event.key)) return;
        if (
          (!event.shiftKey && event.key.startsWith('Arrow')) ||
          /^(Escape|Enter|Tab|Home|End|Delete|Backspace)/.test(event.key)
        )
          reset();
      }
      void onShortcut(event);
    }
    function paste(event: ClipboardEvent) {
      const text = event.clipboardData?.getData('text/plain');
      if (text) handle(event, text, 'paste');
    }
    function before(event: InputEvent) {
      if (composition) {
        event.stopImmediatePropagation();
        return;
      }
      if (
        committed &&
        event.data === committed &&
        (event.inputType === 'insertFromComposition' || event.inputType === 'insertText')
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        committed = undefined;
        return;
      }
      if (event.inputType === 'insertText' && event.data) handle(event, event.data);
    }
    function start(event: CompositionEvent) {
      handle(event, '', 'compose');
    }
    function finish(event: CompositionEvent) {
      if (!composition || !instance) return;
      const initial = composition;
      composition = undefined;
      event.stopImmediatePropagation();
      if (!event.data) return;
      // Some hosts also emit a final beforeinput in this same event turn.
      committed = event.data;
      queueMicrotask(() => {
        committed = undefined;
      });
      const current = cellEndpoints(instance);
      if (
        current?.start.blockId !== initial.start.blockId ||
        current.end.blockId !== initial.end.blockId
      )
        return notice('表格选区已变化，请重新选择。');
      handle(event, event.data);
    }
    const abort = new AbortController();
    const capture = { capture: true, signal: abort.signal };
    root.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button === 0 && !event.ctrlKey) reset();
      },
      capture,
    );
    root.addEventListener('keydown', keyDown, capture);
    root.addEventListener('paste', paste, capture);
    root.addEventListener('beforeinput', before, capture);
    root.addEventListener(
      'input',
      (event) => {
        if (composition) event.stopImmediatePropagation();
      },
      capture,
    );
    root.addEventListener(
      'compositionupdate',
      (event) => {
        if (composition) event.stopImmediatePropagation();
      },
      capture,
    );
    root.addEventListener('compositionstart', start, capture);
    root.addEventListener('compositionend', finish, capture);
    return () => abort.abort();
  }, [canvas, instance, changed, notice, promptBlocks]);
  if (section && (!section.active || !section.host)) return null;
  const displayTools = (tab === '视图' || tab === '试题') && (
    <>
      <div className="wr-commands">
        <WordRibbonTip label="缩小">
          <button
            type="button"
            aria-label="缩小"
            disabled={!viewInstance || pct <= minZoom}
            onClick={() => viewInstance?.setZoom(Math.max(minZoom, pct - 10))}
          >
            <ZoomOut />
            缩小
          </button>
        </WordRibbonTip>
        {extension && promptBlocks && (
          <input
            className="exam-zoom-slider"
            type="range"
            min={minZoom}
            max={MAX_ZOOM}
            value={pct}
            aria-label="缩放比例"
            aria-valuetext={pct + '%'}
            disabled={!viewInstance}
            onChange={(event) => {
              const amount = event.currentTarget.valueAsNumber;
              cancelAnimationFrame(sliderFrame.current);
              sliderFrame.current = requestAnimationFrame(() => viewInstance?.setZoom(amount));
            }}
          />
        )}
        <WordRibbonTip label="恢复到 100%">
          <button
            type="button"
            aria-label="恢复到 100%"
            disabled={!viewInstance}
            onClick={() => viewInstance?.setZoom(100)}
          >
            <strong>{pct}%</strong>重置
          </button>
        </WordRibbonTip>
        <WordRibbonTip label="放大">
          <button
            type="button"
            aria-label="放大"
            disabled={!viewInstance || pct >= MAX_ZOOM}
            onClick={() => viewInstance?.setZoom(Math.min(MAX_ZOOM, pct + 10))}
          >
            <ZoomIn />
            放大
          </button>
        </WordRibbonTip>
        <button
          type="button"
          disabled={!viewInstance}
          aria-pressed={section ? section.view === 'width' : zoom?.mode === 'fit-width'}
          onClick={() =>
            section ? section.zoom.select('width') : viewInstance?.setZoomMode('fit-width')
          }
        >
          <ScanLine />
          适应宽度
        </button>
      </div>
      <div className="wr-commands">
        <button type="button" aria-pressed={guides} onClick={() => onGuides(!guides)}>
          <Crop />
          页边距标记
        </button>
        {!responseOnly && command('ruler', '标尺', Ruler, undefined, true)}
        {!responseOnly && command('formatting-marks', '段落标记', Pilcrow, undefined, true)}
      </div>
      {extension?.layout}
    </>
  );
  const pageTools = (
    <ExamPageTools canvas={canvas} editor={viewInstance} percent={pct}>
      {extension && displayTools}
    </ExamPageTools>
  );
  const ribbon = (
    <div
      className="word-ribbon"
      data-extended={!!extension || undefined}
      data-response-only={responseOnly || undefined}
      data-collapsed={(!expanded && !editingEquation) || undefined}
      onMouseDown={(e) => {
        // Preserve the document selection for buttons. Native selects need their mouse event.
        if (
          (e.target as Element).closest('button') &&
          !(e.target as Element).closest('dialog') &&
          !dialog
        )
          e.preventDefault();
      }}
    >
      <Tooltip.Provider delayDuration={320} skipDelayDuration={160} disableHoverableContent>
        {/* Keep the document header mounted while switching the tool row. */}
        {headerHost ? createPortal(header, headerHost) : header}
        {instance && !!choiceEditor?.rows.length && (
          <WordQuestionFrames
            instance={instance}
            canvas={canvas}
            rows={choiceEditor.rows}
            solution={choice.solution}
            focusRequest={choice.focusRequest}
            clearRequest={choice.clearRequest}
            focusAnswer={(row) => {
              choice.focusAnswer(row);
              selectTab('题目');
            }}
            change={choice.update}
            selected={choice.q?.stem}
            choose={(id) => {
              if (id !== choice.q?.stem || document.activeElement?.closest('.wq-layer')) {
                const start = { kind: 'text', blockId: id, offset: 0 } as const;
                instance.ui.selection.apply({ kind: 'selection', start, end: start });
              }
              selectTab('题目');
              instance.focus({ restoreSelection: true, preventScroll: true });
            }}
          />
        )}
        {!formula && !dialog && instance && canvas.current && (
          <EquationHover
            promptBlocks={promptBlocks}
            key={scale}
            canvas={canvas.current}
            hovered={hovered}
          />
        )}
        {blank.draft && canvas.current && (
          <WordEquation
            notice={notice}
            canvas={canvas.current}
            anchor={blank.draft.anchor}
            initialSource={blank.draft.source}
            initialPixels={18}
            scale={scale}
            commit={commitEquation}
            writeSource={blank.writeSource}
            close={(edge, point) => {
              blank.close(
                point,
                movingSection.current,
                edge === 'nextCell' ? 1 : edge === 'previousCell' ? -1 : 0,
              );
              if (point && extension) selectTab('试题');
            }}
          />
        )}
        {formula && canvas.current && (
          <WordEquation
            notice={notice}
            canvas={canvas.current}
            protectedBlocks={promptBlocks?.current}
            anchor={formula.anchor}
            initialSource={formula.source}
            initialPixels={formula.fontSize}
            initialFormat={formula.format}
            originalXml={formula.xml}
            scale={scale}
            commit={commitEquation}
            remove={async (extra) => {
              if (!instance) throw new Error();
              const { target, xml, blocks } = await extendedEquationTarget(
                instance,
                formula,
                extra,
                promptBlocks?.current,
              );
              if (selectionLocked(target, promptBlocks?.current)) throw new Error();
              if (!xml) throw new Error();
              const caret = extra?.endpoint
                ? (await insertEquationRows(instance, target, [], xml, undefined, true, blocks))
                    .selection
                : await removeEquation(instance, target, xml);
              changed();
              return caret;
            }}
            insert={async (rows, extra) => {
              if (!instance) throw new Error();
              const { target, xml, blocks } = await extendedEquationTarget(
                instance,
                formula,
                extra,
                promptBlocks?.current,
              );
              if (selectionLocked(target, promptBlocks?.current)) throw new Error();
              if (rows.length > 1 && target.start.kind === 'text')
                await choice.extendLast(target.start.blockId);
              // Snapshot before the write replaces the empty painted line.
              const anchor = formula.anchor;
              const center = !formula.xml && centerNewEquation(anchor?.paragraph);
              const existing =
                !formula.xml && rows.length === 1 && !paragraphContent(anchor?.paragraph)
                  ? (anchor?.line?.getBoundingClientRect().height ?? 0) / scale
                  : 0;
              // The first paint can precede the asynchronous insertion result.
              const cache = sources.current;
              for (const { omml, source } of rows) {
                if (!omml) continue;
                cache.set(equationKey(omml), source);
                if (cache.size > 100) cache.delete(cache.keys().next().value!);
              }
              const { selection } = await insertEquationRows(
                instance,
                target,
                rows.map((row) => ({ ...row, length: row.omml ? equationLength(row.omml) : 0 })),
                xml,
                async (positions) => {
                  // Never retry a successful write for a spacing failure.
                  for (const { blockId, line } of positions) {
                    if (!line) continue;
                    try {
                      await setEquationSpacing(instance, blockId, line, existing);
                      if (center) {
                        await instance.activeEditor?.doc?.format.paragraph.setAlignment(
                          {
                            target: { kind: 'block', nodeType: 'paragraph', nodeId: blockId },
                            alignment: 'center',
                          },
                          { changeMode: 'direct' },
                        );
                      }
                    } catch {
                      notice('公式已保存，段落行距未调整');
                    }
                  }
                },
                !!extra,
                blocks,
                !!formula.anchor?.cell,
              );
              changed();
              return selection;
            }}
            close={async (edge, point, written) => {
              if (movingSection.current) {
                setFormula(null);
                return;
              }
              // A click in the margin may have no corresponding caret.
              if (point && instance) {
                try {
                  // The equation overlay consumed the click. Only follow its
                  // destination once the draft has successfully closed.
                  if (practice && canvas.current && promptBlocks) {
                    const nextTab = paperTabAt(
                      canvas.current,
                      point,
                      instance,
                      promptBlocks.current,
                    );
                    if (nextTab && nextTab !== tab) selectTab(nextTab);
                  }
                  const next = [
                    ...(canvas.current?.querySelectorAll<HTMLElement>(
                      '.ts-tchrome-cell .sd-math,.ts-table-origins .sd-math',
                    ) ?? []),
                  ].find((run) => {
                    const rect = run.getBoundingClientRect();
                    return (
                      point.x >= rect.left &&
                      point.x <= rect.right &&
                      point.y >= rect.top &&
                      point.y <= rect.bottom
                    );
                  });
                  const block = next?.closest<HTMLElement>('[data-block-id]')?.dataset.blockId;
                  if (block && next?.dataset.pmStart) {
                    pendingCellClick.current = {
                      block,
                      offset: next.dataset.pmStart,
                      x: point.x,
                      y: point.y,
                    };
                    setFormula(null);
                    return;
                  }
                  // Hit testing while the MathLive surface is mounted resolves
                  // the overlay instead of the clicked document text.
                  setFormula(null);
                  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
                  const destination = point.destination;
                  const para = destination
                    ? canvas.current?.querySelector<HTMLElement>(
                        '.ts-para[data-block-id="' + CSS.escape(destination.block) + '"]',
                      )
                    : null;
                  const box = para?.getBoundingClientRect();
                  const hit = await instance.ui.viewport.positionAt({
                    x: point.x,
                    y: box && destination ? box.top + destination.dy : point.y,
                  });
                  if (hit.status === 'resolved') {
                    const end = hit.target.end;
                    if (
                      destination &&
                      box &&
                      end.kind === 'text' &&
                      end.blockId !== destination.block &&
                      para &&
                      equationCell(para)?.parentElement?.classList.contains('ts-table-nested')
                    ) {
                      const pos = {
                        ...end,
                        blockId: destination.block,
                        offset: nestedTextOffset(para, point.x, box.top + destination.dy),
                      };
                      instance.ui.selection.apply({ kind: 'selection', start: pos, end: pos });
                    } else instance.ui.selection.apply(hit.target);
                  }
                  instance.focus({ restoreSelection: true, preventScroll: true });
                  return;
                } catch {
                  // The write has already succeeded. Never retry it for a caret error.
                }
              }
              if (!point && edge && instance) {
                const { start, end } = written ?? formula.target;
                if (
                  edge === 'nextCell' ||
                  edge === 'previousCell' ||
                  edge === 'cellUp' ||
                  edge === 'cellDown' ||
                  edge === 'selectCellUp' ||
                  edge === 'selectCellDown'
                ) {
                  // Resume the table's native navigation from the committed run.
                  // The SDK owns merged cells, cell selection and last-row insertion.
                  instance.ui.selection.apply({ kind: 'selection', start: end, end });
                  setFormula(null);
                  const key =
                    edge === 'cellUp' || edge === 'selectCellUp'
                      ? 'ArrowUp'
                      : edge === 'cellDown' || edge === 'selectCellDown'
                        ? 'ArrowDown'
                        : 'Tab';
                  requestAnimationFrame(() => {
                    instance.focus({ restoreSelection: true, preventScroll: true });
                    const host = canvas.current?.querySelector('[data-v2-ime-host]');
                    host?.dispatchEvent(
                      new KeyboardEvent('keydown', {
                        key,
                        code: key,
                        shiftKey:
                          edge === 'previousCell' ||
                          edge === 'selectCellUp' ||
                          edge === 'selectCellDown',
                        bubbles: true,
                        cancelable: true,
                      }),
                    );
                  });
                  return;
                }
                let pos = edge === 'before' || edge === 'delete' ? start : end;
                let selection: SelectionTarget | undefined;
                if (
                  edge !== 'paragraph' &&
                  edge !== 'before' &&
                  edge !== 'after' &&
                  edge !== 'select' &&
                  edge !== 'delete'
                ) {
                  try {
                    const result = await equationBoundary(
                      instance,
                      written ?? formula.target,
                      edge,
                      promptBlocks?.current,
                    );
                    selection = result.selection;
                    afterMath.current =
                      edge === 'extendRight' && result.textOnly ? selection : null;
                    if (result.changed) changed();
                  } catch {
                    pos = edge.endsWith('Left') ? start : end;
                    notice('无法确认相邻内容的位置，请在正文中重试。');
                  }
                }
                if (edge === 'paragraph' && pos.kind === 'text') {
                  // Use the post-insert offset, not the painted width of a math run.
                  // The paragraph below must not inherit a tall equation's line height.
                  const doc = instance.activeEditor?.doc;
                  try {
                    if (!doc) throw new Error();
                    const result = await doc.blocks.split(
                      {
                        target: { kind: 'block', nodeType: 'paragraph', nodeId: pos.blockId },
                        offset: pos.offset,
                      },
                      { changeMode: 'direct' },
                    );
                    if (!result.success) throw new Error();
                    pos = { ...pos, blockId: result.inserted.nodeId, offset: 0 };
                    changed();
                    if ((written || formula.xml) && result.inserted.nodeType === 'paragraph') {
                      if (
                        !formula.anchor?.cell &&
                        (formula.anchor?.printed?.closest('[data-we-display]') ||
                          (!formula.xml && centerNewEquation(formula.anchor?.paragraph)))
                      ) {
                        await doc.format.paragraph.setAlignment(
                          {
                            target: { ...result.inserted, nodeType: 'paragraph' },
                            alignment: 'left',
                          },
                          { changeMode: 'direct' },
                        );
                      }
                      await doc.format.paragraph.setSpacing(
                        {
                          target: { ...result.inserted, nodeType: 'paragraph' },
                          lineRule: 'auto',
                          line: 240,
                        },
                        { changeMode: 'direct' },
                      );
                    }
                  } catch {
                    notice(
                      end.kind === 'text' && pos.blockId === end.blockId
                        ? '换行未完成，请在正文中按回车重试。'
                        : '已换行，段落间距未调整。',
                    );
                  }
                }
                instance.ui.selection.apply(
                  selection ?? {
                    kind: 'selection',
                    start: edge === 'select' ? start : pos,
                    end: pos,
                  },
                );
              }
              setFormula(null);
              if (instance) {
                const resume = () =>
                  instance.focus({ restoreSelection: !!edge, preventScroll: true });
                // Restore focus synchronously so the next keystroke goes into the document.
                if (edge === 'paragraph' || edge === 'delete' || edge?.startsWith('erase'))
                  resume();
                else requestAnimationFrame(resume);
              }
            }}
          />
        )}
        <WordRibbonStrip tab={tab} inert={!!editingEquation}>
          {extension &&
            (tab === '试题' || tab === '答题卡' || tab === '课堂') &&
            extension.tools(
              tab,
              () => {
                selectTab(home);
                tabList.current?.querySelector('button')?.focus({ preventScroll: true });
              },
              pageTools,
            )}
          {targetPicture && instance && (
            <PictureTools
              key={targetPicture.id}
              controller={picture}
              item={targetPicture}
              visible={tab === '图片格式'}
            />
          )}
          {table && instance && (
            <TableTools
              ref={tableActions}
              canvas={canvas}
              key={table.id}
              protectedBlocks={promptBlocks}
              target={table}
              instance={instance}
              layout={tab === '表格布局' ? true : tab === '表格设计' ? false : null}
              notice={notice}
              changed={changed}
            />
          )}
          {tab === '代码' && notebook && <PythonTools book={notebook} />}
          {tab === '题目' &&
            choice.tools(
              <>
                {insert('formula', '公式', Pi)}
                {insert('table', '表格', Table2)}
                {insert('image', '图片', ImagePlus)}
                {codeButton}
              </>,
            )}
          {tab === '文件' && (
            <div className="wr-commands">
              {renderSave?.(false)}
              {fileActions}
              {extension?.file}
            </div>
          )}
          {tab === '开始' && responseOnly && (fieldTools || textField) && (
            <div className="wr-commands" role="group" aria-label="填空操作">
              {blank.available && insert('formula', '公式', Pi)}
              {navigation && navigation.count > 1 && (
                <>
                  <button
                    type="button"
                    disabled={navigation.index <= 0}
                    onClick={() => navigation.focus(-1)}
                  >
                    <ChevronLeft />
                    上一空
                  </button>
                  <button
                    type="button"
                    disabled={navigation.index >= navigation.count - 1}
                    onClick={() => navigation.focus(1)}
                  >
                    <ChevronRight />
                    下一空
                  </button>
                </>
              )}
              {fieldTools && (
                <button type="button" disabled={!blank.selection} onClick={blank.clear}>
                  <Eraser />
                  清空此处
                </button>
              )}
            </div>
          )}
          {tab === '开始' &&
            responseOnly &&
            !fieldTools &&
            !extension?.responseHome &&
            textField && (
              <div className="wr-commands" role="group" aria-label="文本操作">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      !canvas.current?.contains(textField.element) ||
                      textField.element.closest('[hidden],[inert]')
                    )
                      return;
                    textField.element.focus();
                    textField.element.select();
                  }}
                >
                  <ScanLine />
                  全选本格
                </button>
              </div>
            )}
          {tab === '开始' && responseOnly && extension?.responseHome}
          {tab === '开始' && !responseOnly && (
            <>
              {richGrid && promptBlocks?.current instanceof AnswerTableBlocks && (
                <GridNavigation instance={instance} canvas={canvas} guard={promptBlocks.current} />
              )}
              <div className="wr-stack wr-history">
                <div className="wr-row">
                  {command('undo', '撤销', Undo2)}
                  {command('redo', '重做', Redo2)}
                </div>
                <div className="wr-row">
                  {command('copy-format', '格式刷', Paintbrush)}
                  {renderSave?.(true)}
                </div>
              </div>
              <div className="wr-stack wr-type">
                <div className="wr-row wr-font">
                  {font('font-family', '字体')}
                  {font('font-size', '字号')}
                  {command('grow-font', '增大字号', AArrowUp)}
                  {command('shrink-font', '减小字号', AArrowDown)}
                  {command('clear-formatting', '清除格式', Eraser)}
                </div>
                <div className="wr-row wr-colors">
                  {command('bold', '加粗', Bold)}
                  {command('italic', '斜体', Italic)}
                  {command('underline', '下划线', Underline)}
                  {command('strikethrough', '删除线', Strikethrough)}
                  <WordRibbonTip label={wordKeyLabel('下标', 'subscript')}>
                    <button
                      type="button"
                      aria-label="下标"
                      aria-pressed={script === 'subscript'}
                      disabled={!instance || !!formula || !!mathSize}
                      onClick={() => void toggleInline('subscript')}
                    >
                      <Subscript />
                    </button>
                  </WordRibbonTip>
                  <WordRibbonTip label={wordKeyLabel('上标', 'superscript')}>
                    <button
                      type="button"
                      aria-label="上标"
                      aria-pressed={script === 'superscript'}
                      disabled={!instance || !!formula || !!mathSize}
                      onClick={() => void toggleInline('superscript')}
                    >
                      <Superscript />
                    </button>
                  </WordRibbonTip>
                  {colorButton('highlight-color')}
                  {colorButton('text-color')}
                </div>
              </div>
              <div className="wr-stack wr-paragraph">
                <div className="wr-row">
                  {lists}
                  {indentation}
                </div>
                <div className="wr-row">
                  {alignment}
                  {spacing}
                  {command('formatting-marks', '段落标记', Pilcrow)}
                </div>
              </div>
              {!handout && (expanded || formula) && (
                <WordStyles
                  instance={instance}
                  locked={answerLocked}
                  disabled={!instance || !!formula || states?.['linked-style']?.enabled === false}
                  notice={notice}
                  changed={changed}
                />
              )}
              <div className="wr-commands wr-shortcuts">
                {richGrid && (
                  <button
                    type="button"
                    title="切换代码格式和语法高亮"
                    aria-label="代码"
                    aria-pressed={codeActive}
                    disabled={!instance || answerLocked()}
                    onClick={() => {
                      const family = states?.['font-family']?.value;
                      if (!codeActive && typeof family === 'string' && family)
                        previousFont.current = family;
                      void run('font-family', codeActive ? previousFont.current : codeFont);
                    }}
                  >
                    <CodeXml />
                    代码
                  </button>
                )}
                {insert('formula', '公式', Pi)}
                {insert('image', '图片', ImagePlus)}
                {insert('table', '表格', Table2)}
              </div>
            </>
          )}
          {/* Keep page portals and undo history alive when the tool row changes. */}
          {drawing}
          {tab === '插入' && (
            <WordInsertBar
              equationsOnly={fixedGrid}
              canvas={canvas}
              instance={instance}
              promptBlocks={promptBlocks}
              table={!!table}
              openInsert={openInsert}
              changed={changed}
              notice={notice}
            >
              {insert('table', '表格', Table2)}
              {choice.insert}
              {codeButton}
            </WordInsertBar>
          )}
          {tab === '布局' && (
            <>
              {alignment}
              {lists}
              <div className="wr-commands">
                {indentation}
                {spacing}
              </div>
            </>
          )}
          {tab === '视图' && (
            <>
              {section && pageTools}
              {displayTools}
            </>
          )}
        </WordRibbonStrip>
      </Tooltip.Provider>
      {context.menu && instance && (
        <WordContextMenu
          chooseDocx={chooseDocx}
          key={context.menu.id}
          menu={context.menu}
          close={context.close}
          instance={instance}
          canvas={canvas}
          notice={notice}
          table={table}
          actions={tableActions}
          remove={setDeleting}
          format={run}
          link={() => openInsert('link')}
        />
      )}
      {deleting && instance && (
        <WordTableDialog
          kind="delete"
          target={deleting}
          cancel={() => {
            setDeleting(undefined);
            requestAnimationFrame(() =>
              instance.focus({ restoreSelection: true, preventScroll: true }),
            );
          }}
          submit={confirmDelete}
        />
      )}
      {dialog && instance && (
        <WordInsertDialog
          kind={dialog.kind}
          selectedText={dialog.label}
          close={() => {
            setDialog(null);
            requestAnimationFrame(() =>
              instance.focus({ preventScroll: true, restoreSelection: true }),
            );
          }}
          insert={async (item) => {
            const tableId =
              item.kind === 'table'
                ? await createTable(dialog.target, item)
                : await insertWordContent(instance, dialog.target, item, canvas.current);
            if (tableId) setTableTab('表格设计');
            if (tableId) await focusCell(instance, tableId).catch(() => undefined);
            changed();
          }}
        />
      )}
    </div>
  );
  const host = handout?.strip ?? section?.host;
  return host ? createPortal(ribbon, host) : ribbon;
}
