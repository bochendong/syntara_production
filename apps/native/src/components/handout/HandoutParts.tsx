import { Fragment, useMemo } from 'react';
import { formatPartLabel, multipartParts } from '../../data/multipart-problem';
import type { PrintedParts } from '../../data/handout-printed-parts';
import type { LocalProblem } from '../../domain/models';
import { InkRegion } from '../InkRegion';
import type { HandoutPractice } from '../../data/handout-exam';
import type { ReaderTarget } from '../ReaderRibbon';
import { HandoutResponse } from './HandoutResponse';
import { typeset } from './printed-content';

function PrintedPrompt({ text, image }: { text: string; image?: HTMLImageElement }) {
  const paragraph = useMemo(() => {
    const p = document.createElement('p');
    p.className = 'hl-printed-question';
    p.append(typeset(text, image?.cloneNode() as HTMLImageElement | undefined));
    return p;
  }, [text, image]);
  return (
    <div
      className="wl-origin"
      ref={(el) => {
        if (el && el.firstChild !== paragraph) el.replaceChildren(paragraph);
      }}
    />
  );
}

export function HandoutParts({
  index,
  targetTools,
  problem,
  handout,
  printed,
  row,
  image,
  first,
  pageBreak,
  blocks,
}: {
  index: number;
  targetTools?: ReaderTarget;
  problem: LocalProblem;
  handout: HandoutPractice;
  printed: PrintedParts;
  row: number;
  image?: HTMLImageElement;
  first: boolean;
  pageBreak: boolean;
  blocks: readonly { page: boolean }[];
}) {
  const parts = useMemo(() => multipartParts(problem), [problem]);
  const shared = printed.firstPartRow === undefined && !!printed.stem;
  return (
    <>
      {shared && (
        <div
          className="wl-static wl-exercise"
          data-unit=""
          data-question={problem.order}
          data-page={pageBreak || undefined}
          data-keep="true"
          data-exercise={first ? index : undefined}
        >
          <InkRegion legacy anchor={'p:' + row}>
            <PrintedPrompt text={printed.stem} image={image} />
          </InkRegion>
        </div>
      )}
      {parts.map((part, i) => {
        const group = i ? problem.order + ':' + part.label : String(problem.order);
        const sourceRow = printed.parts[i].row;
        // Parts transcribed from one scan share its single break. A separate
        // Word paragraph may also have a break explicitly set by the teacher.
        const newPage =
          i === 0 ? !shared && pageBreak : sourceRow !== undefined && blocks[sourceRow]?.page;
        const anchor =
          sourceRow !== undefined || (!shared && !i)
            ? 'p:' + (sourceRow ?? row)
            : 'p:' + row + ':part:' + part.label;
        const marks = part.points
          ? ' (' + part.points + (part.points === 1 ? ' point)' : ' points)')
          : '';
        return (
          <Fragment key={part.label}>
            <div
              className="wl-static wl-exercise"
              data-unit=""
              data-question={group}
              data-part={part.label}
              data-page={newPage || undefined}
              data-keep="true"
              data-exercise={!i && first && !shared ? index : undefined}
              style={shared && !i ? { paddingTop: 14 } : undefined}
            >
              <InkRegion legacy anchor={anchor}>
                <PrintedPrompt
                  text={formatPartLabel(part.label) + marks + ' ' + printed.parts[i].stem}
                />
              </InkRegion>
            </div>
            <div
              data-question={group}
              data-response={index}
              data-part={part.label}
              className="wl-response-unit"
              tabIndex={-1}
            >
              <HandoutResponse
                targetTools={
                  (targetTools?.part ? part.label === targetTools.part : !i)
                    ? targetTools
                    : undefined
                }
                problem={problem}
                part={part}
                handout={handout}
              />
            </div>
          </Fragment>
        );
      })}
    </>
  );
}
