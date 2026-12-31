import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import type { BuiltInCommandId, ToolbarSnapshotSlice } from 'superdoc/ui';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Paintbrush,
  Subscript,
  Superscript,
  AArrowUp,
  AArrowDown,
  AlignVerticalSpaceAround,
  Eraser,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  ListTree,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  Pilcrow,
  type LucideIcon,
} from 'lucide-react';
import WordRibbonTip from './WordRibbonTip';
import WordFontSelect from './WordFontSelect';
import WordStyles from './WordStyles';
import WordColorButton, { type WordColorCommand } from './WordColorButton';
import WordInsertButton, { type QuickInsert } from './WordInsertButton';
import { wordKeyLabel } from './word-shortcuts';
import type { WordScript } from './word-script';

export const defaultColors = { 'text-color': '#DC3030', 'highlight-color': 'yellow' };

type Editor = {
  instance: SuperDocInstance | null;
  states?: ToolbarSnapshotSlice['commands'];
  command: (id: BuiltInCommandId, title: string, icon: LucideIcon, value?: string) => ReactNode;
  run: (id: BuiltInCommandId, value?: string | number) => void;
  listLevel: (level: number) => void;
  mathSize?: number;
  caretSize?: number;
  script?: WordScript;
  toggleInline: (position: WordScript) => void;
  formula: boolean;
  colors: typeof defaultColors;
  setColors: Dispatch<SetStateAction<typeof defaultColors>>;
  notice: (text: string) => void;
  changed: () => void;
  answerLocked: () => boolean;
  showStyles: boolean;
};

function unavailableCommand(_id: BuiltInCommandId, title: string, Icon: LucideIcon) {
  return (
    <button type="button" aria-label={title} disabled>
      <Icon />
    </button>
  );
}

// A handout preview shares Home, but never binds document editing commands.
export default function WordFormattingTools({
  editor,
  layout = false,
  save,
  insert = (kind) => <WordInsertButton kind={kind} disabled />,
  children,
}: {
  editor?: Editor;
  layout?: boolean;
  save?: ReactNode;
  insert?: (kind: QuickInsert) => ReactNode;
  children?: ReactNode;
}) {
  const {
    instance = null,
    states,
    mathSize,
    caretSize,
    script,
    formula,
    command = unavailableCommand,
    colors = defaultColors,
  } = editor ?? {};
  function colorButton(id: WordColorCommand) {
    return (
      <WordColorButton
        command={id}
        value={colors[id]}
        disabled={!instance}
        apply={(value, name) => {
          if (!editor) return;
          editor.setColors((prev) => ({ ...prev, [id]: value }));
          if (states?.[id]?.enabled === false) {
            editor.notice(
              '已选' +
                name +
                '，选中文字后点击' +
                (id === 'text-color' ? '字体颜色' : '高亮') +
                '图标应用',
            );
            return;
          }
          editor.run(id, value);
        }}
      />
    );
  }
  function font(id: 'font-family' | 'font-size', title: string) {
    const active =
      id === 'font-size' ? (mathSize ?? caretSize ?? states?.[id]?.value) : states?.[id]?.value;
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
        onChange={(value) => editor?.run(id, id === 'font-size' ? Number(value) : value)}
      />
    );
  }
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
            onChange={(e) => editor?.listLevel(Number(e.target.value))}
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
          onChange={(e) => editor?.run('line-height', Number(e.target.value))}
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

  if (layout)
    return (
      <>
        {alignment}
        {lists}
        <div className="wr-commands">
          {indentation}
          {spacing}
        </div>
      </>
    );
  return (
    <>
      {' '}
      <div className="wr-stack wr-history">
        <div className="wr-row">
          {command('undo', '撤销', Undo2)}
          {command('redo', '重做', Redo2)}
        </div>
        <div className="wr-row">
          {command('copy-format', '格式刷', Paintbrush)}
          {save}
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
              onClick={() => editor?.toggleInline('subscript')}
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
              onClick={() => editor?.toggleInline('superscript')}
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
      {(!editor || editor.showStyles) && (
        <WordStyles
          instance={instance}
          locked={editor?.answerLocked}
          disabled={!instance || !!formula || states?.['linked-style']?.enabled === false}
          notice={editor?.notice ?? noop}
          changed={editor?.changed ?? noop}
        />
      )}
      <div className="wr-commands wr-shortcuts">
        {children}
        {insert('formula')}
        {insert('image')}
        {insert('table')}
      </div>
    </>
  );
}
function noop() {}
