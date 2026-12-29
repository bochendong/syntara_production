import { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { memoryReferenceError, withFields, type WordFill } from '../../../../lib/word-question';
import { CodeAnswerEditor } from './problem-bank/code-answer-editor';
import { MemoryCanvas } from './MemoryCanvas';
import { MemoryStructure } from './WordMemoryStructure';
import './word-memory.css';

export function newMemoryQuestion(): WordFill {
  const fields: WordFill['fields'] = [];
  function blank(answer: string) {
    const id = String(fields.length + 1);
    fields.push({ id, points: 1, answer });
    return { blankId: id };
  }
  const memoryDiagram = {
    frames: ['__main__', 'add_item'],
    variables: [
      { name: 'a', reference: 'id1' },
      { name: 'items', frame: 1, reference: blank('id1') },
    ],
    objects: [
      { id: 'id1', pythonType: 'list', value: ['id2', 'id3', blank('id4')] },
      ...[2, 5, 7].map((n, i) => ({ id: 'id' + (i + 2), pythonType: 'int', value: String(n) })),
    ],
    listCount: blank('1'),
  };
  return {
    kind: 'memory',
    stem: '',
    after: '',
    fields,
    points: fields.length,
    starterCode: 'def add_item(items):\n    items.append(7)\n\na = [2, 5]\nadd_item(a)',
    memoryDiagram,
  };
}

type Props = {
  q: WordFill;
  change: (q: WordFill) => void;
  reference: boolean;
};

export function WordMemory({ q, change, reference }: Props) {
  const [editing, setEditing] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const diagram = q.memoryDiagram;
  if (!diagram) return null;
  const referenceError = reference ? memoryReferenceError(q) : undefined;
  return (
    <>
      {!editing && (
        <button type="button" className="wm-edit" onClick={() => setEditing(true)}>
          <Settings2 size="1em" /> 编辑内存图
        </button>
      )}
      <div className="wq-preview wm-preview">
        {editing ? (
          <MemoryStructure
            q={q}
            diagram={diagram}
            apply={(next) => {
              if (next) change(next);
              setEditing(false);
            }}
          />
        ) : (
          <>
            <div
              className="wm-code"
              style={{
                height:
                  Math.min(10, Math.max(3, (q.starterCode ?? '').split('\n').length)) * 1.36 +
                  1.7 +
                  'em',
              }}
            >
              <CodeAnswerEditor
                locale="zh-CN"
                plain
                indentGuides
                value={q.starterCode ?? ''}
                placeholder="输入题目的 Python 代码"
                onChange={(text) => {
                  setTooLong(text.length > 16000);
                  if (text.length > 16000) return false;
                  change({ ...q, starterCode: text });
                }}
              />
            </div>
            {tooLong && <span role="alert">代码不能超过 16000 个字符。</span>}
            {referenceError && <div role="alert">{referenceError}</div>}
            <MemoryCanvas
              diagram={diagram}
              onLayout={(layout) =>
                change({
                  ...q,
                  memoryDiagram: {
                    ...diagram,
                    variables: diagram.variables.map((v, i) => ({
                      ...v,
                      position: layout['v' + i],
                    })),
                    objects: diagram.objects.map((o, i) => ({ ...o, position: layout['o' + i] })),
                  },
                })
              }
              values={
                reference ? Object.fromEntries(q.fields.map((f) => [f.id, f.answer ?? ''])) : {}
              }
              onChange={
                !reference
                  ? undefined
                  : (id, value) => {
                      if (!reference || value.length > 1024) return;
                      change(
                        withFields(
                          q,
                          q.fields.map((f) =>
                            f.id === id
                              ? { id: f.id, points: f.points, answer: value || undefined }
                              : f,
                          ),
                        ),
                      );
                    }
              }
            />
          </>
        )}
      </div>
    </>
  );
}
