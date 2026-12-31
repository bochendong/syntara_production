import { FilePlus2 } from 'lucide-react';
import { memo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  paperLabels,
  paperPattern,
  type AnswerGrid,
  type PagePosition,
  type WordPaper,
} from './word-paper';
import './word-page-menu.css';

const positions = { before: '在此之前', after: '在此之后', end: '最后页面' } as const;

export const PaperBackground = memo(function PaperBackground({
  paper,
  width,
  height,
  answerGrid,
  preview = false,
}: {
  paper: WordPaper;
  width: number;
  height: number;
  answerGrid?: AnswerGrid;
  preview?: boolean;
}) {
  const { lines, background, color, weight, dots, step, marginRule } = paperPattern(
    paper,
    width,
    height,
    answerGrid,
  );
  return (
    <svg
      aria-hidden="true"
      className="word-paper-bg"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
    >
      <rect width={width} height={height} fill={'#' + background} />
      {lines.length > 0 && (
        <path
          d={lines.map(([x, y, u, v]) => `M${x} ${y}L${u} ${v}`).join('')}
          stroke={'#' + color}
          strokeWidth={preview ? weight * 2.6 : weight}
          strokeLinecap="round"
          strokeDasharray={dots ? `0.1 ${step - 0.1}` : undefined}
        />
      )}
      {marginRule && (
        <line
          x1={marginRule.x}
          x2={marginRule.x}
          y1={0}
          y2={height}
          stroke={'#' + marginRule.color}
          strokeWidth={preview ? 4 : marginRule.width}
        />
      )}
    </svg>
  );
});

// Only reuse graphics already rendered by this document. Do not copy
// the body, annotations, or paths from another open Word pane.
function templateImages(sheet?: HTMLElement) {
  const page = sheet?.parentElement;
  if (!page) return [];
  const rect = page.getBoundingClientRect();
  if (!rect.width || !rect.height) return [];
  return Array.from(
    page.querySelectorAll<HTMLImageElement>(
      ':scope > :is([data-layout-story^="header:"],[data-layout-story^="footer:"]) img',
    ),
  ).flatMap((image) => {
    const src = image.currentSrc;
    if (!src.startsWith('blob:') && !src.startsWith('data:image/')) return [];
    const box = image.getBoundingClientRect();
    if (!box.width || !box.height) return [];
    return [
      {
        src,
        style: {
          position: 'absolute' as const,
          top: (100 * (box.top - rect.top)) / rect.height + '%',
          left: (100 * (box.left - rect.left)) / rect.width + '%',
          width: (100 * box.width) / rect.width + '%',
          height: (100 * box.height) / rect.height + '%',
          filter: image.style.filter,
        },
      },
    ];
  });
}

export function WordPageMenu({
  current,
  add,
}: {
  current: () => { page: number; paper: WordPaper; sheet?: HTMLElement };
  add: (position: PagePosition, paper: WordPaper, page: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [position, setPosition] = useState<PagePosition>('after');
  const [source, setSource] = useState<{
    page: number;
    paper: WordPaper;
    images: ReturnType<typeof templateImages>;
  }>();
  return (
    <>
      <button
        type="button"
        aria-label="添加页面"
        title="添加页面"
        aria-haspopup="dialog"
        aria-expanded={!!source}
        onClick={(event) => {
          const pane = event.currentTarget.closest('.word-pane')?.getBoundingClientRect();
          const box = event.currentTarget.getBoundingClientRect();
          const menu = dialog.current;
          if (!menu) return;
          menu.style.top = Math.min(box.bottom + 12, window.innerHeight / 2) + 'px';
          menu.style.setProperty('--menu-top', menu.style.top);
          menu.style.right =
            Math.max(8, window.innerWidth - (pane?.right ?? box.right) + 12) + 'px';
          menu.style.width = Math.min(354, (pane?.width ?? window.innerWidth) - 24) + 'px';
          setPosition('after');
          const { page, paper, sheet } = current();
          setSource({ page, paper, images: paper === 'current' ? templateImages(sheet) : [] });
          menu.showModal();
        }}
      >
        <FilePlus2 />
        <span>加页</span>
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="word-page-menu"
          aria-label="添加页面"
          onClose={() => setSource(undefined)}
          onClick={(event) => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          <div>
            <h2>添加页面</h2>
            <div className="word-page-positions" role="group" aria-label="插入位置">
              {(Object.keys(positions) as PagePosition[]).map((key) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={position === key}
                  onClick={() => setPosition(key)}
                >
                  {positions[key]}
                </button>
              ))}
            </div>
            <h3>常用模板</h3>
            <div className="word-page-templates">
              {source &&
                (Object.keys(paperLabels) as WordPaper[]).map((key) => {
                  const paper = key === 'current' ? source.paper : key;
                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => {
                        dialog.current?.close();
                        add(position, paper, source.page);
                      }}
                    >
                      <span>
                        <PaperBackground paper={paper} width={440} height={570} preview />
                        {key === 'current' &&
                          source.images.map(({ src, style }, i) => (
                            <img key={i} alt="" src={src} style={style} />
                          ))}
                      </span>
                      {paperLabels[key]}
                    </button>
                  );
                })}
            </div>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
