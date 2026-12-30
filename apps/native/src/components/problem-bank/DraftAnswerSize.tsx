import { useState } from 'react';
import { wordAnswerSizeLabels } from '../../../../../lib/word-answer-size';
import { AnswerSizeTools } from '../AnswerSizeTools';
import type { ProblemDraftItem } from '../../data/platform-api-client';
import { changeDraftSize, draftAnswerAreas, type DraftSizes } from './draft-answer-size';

export function DraftAnswerSize({
  problem,
  changes,
  onChange,
  onSave,
  busy,
  pendingFigure,
}: {
  problem: ProblemDraftItem;
  changes: DraftSizes;
  onChange: (changes: DraftSizes) => void;
  onSave: () => void;
  busy: boolean;
  pendingFigure: boolean;
}) {
  const areas = draftAnswerAreas(problem.publicContent);
  const [index, setIndex] = useState(0);
  const area = areas[index];
  if (!area) return null;
  const selected = changes.get(area.index) ?? area.size;
  const disabled = busy || pendingFigure;
  return (
    <section className="pd-sizes" aria-label="作答区大小">
      <div className="pd-size-header">
        <strong>作答区大小</strong>
        {!selected ? (
          <span>沿用原布局</span>
        ) : area.inherited && !changes.has(area.index) ? (
          <span>沿用大题设置</span>
        ) : null}
        {changes.size > 0 && <span role="status">未保存</span>}
      </div>
      {area.index >= 0 && (
        <div className="pd-size-parts" role="group" aria-label="选择小问">
          {areas.map((entry) => {
            const value = changes.get(entry.index) ?? entry.size;
            return (
              <button
                key={entry.index}
                type="button"
                aria-pressed={entry.index === index}
                disabled={busy}
                onClick={() => setIndex(entry.index)}
              >
                {entry.label} · {value ? wordAnswerSizeLabels[value].name : '原布局'}
              </button>
            );
          })}
        </div>
      )}
      <AnswerSizeTools
        layout="draft"
        label={area.label + '作答区大小'}
        value={selected}
        busy={disabled}
        change={(size) => onChange(changeDraftSize(changes, area, size))}
      />
      <div className="pd-size-footer">
        <p>
          {pendingFigure
            ? '请先保存题图或清除选区。'
            : '按页内可用高度预留，内容较多时会自动撑开。'}
        </p>
        {changes.size > 0 && (
          <>
            {changes.size > 1 && changes.has(area.index) && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  const next = new Map(changes);
                  next.delete(area.index);
                  onChange(next);
                }}
              >
                撤销本问
              </button>
            )}
            <button type="button" disabled={disabled} onClick={() => onChange(new Map())}>
              {changes.size > 1 ? '撤销全部' : '撤销修改'}
            </button>
            <button type="button" className="pd-size-save" disabled={disabled} onClick={onSave}>
              保存大小
            </button>
          </>
        )}
      </div>
    </section>
  );
}
