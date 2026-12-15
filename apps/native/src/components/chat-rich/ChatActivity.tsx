import { useCallback, useMemo, useState } from 'react';
import {
  RotateCcw,
  MessageCircleQuestion,
  PenLine,
  Mic,
  ChartSpline,
  Shapes,
  ListChecks,
} from 'lucide-react';
import { ChatExercises } from './ChatExercises';
import { ChatVisuals } from './ChatVisuals';
import { ChatAnswer } from './ChatAnswer';
import { useChatInteraction } from './chat-interaction';
import './chat-activity.css';

import { fromChat } from '../../data/teaching';
import { readActivity } from './activity-data';
function Card({ activity }: { activity: NonNullable<ReturnType<typeof readActivity>> }) {
  const { kind, title, data } = activity;
  const { ask, report, insertLesson } = useChatInteraction();
  const lesson = insertLesson && fromChat(kind, title, data);
  const [version, setVersion] = useState(0);
  const [last, setLast] = useState('');
  const record = useCallback(
    (value: string) => {
      const description = '「' + title + '」' + value;
      report(description);
      setLast(description);
    },
    [report, title],
  );
  const answer = kind === 'ink' || kind === 'oral';
  const visual = ['plot', 'structure', 'experiment', 'map'].includes(kind);
  const Widget = answer ? ChatAnswer : visual ? ChatVisuals : ChatExercises;
  const Icon =
    kind === 'ink'
      ? PenLine
      : kind === 'oral'
        ? Mic
        : kind === 'plot'
          ? ChartSpline
          : visual
            ? Shapes
            : ListChecks;
  return (
    <section className="chat-activity" aria-label={title}>
      <header className="ca-title">
        <Icon size={18} />
        <strong>{title}</strong>
        {lesson && (
          <button
            type="button"
            onClick={() => insertLesson?.(lesson)}
            style={{ width: 'auto', fontSize: 13 }}
          >
            插入讲义
          </button>
        )}
        {!answer && (
          <button
            type="button"
            aria-label={'重置' + title}
            title="重置"
            onClick={() => {
              setVersion((v) => v + 1);
              setLast('');
              report('已重置「' + title + '」，还没有新操作。');
            }}
          >
            <RotateCcw size={15} />
          </button>
        )}
      </header>
      <Widget key={version} kind={kind} data={data} report={record} />
      {!answer && last && ask && (
        <div className="ca-actions">
          <button
            type="button"
            onClick={() => {
              report(last);
              ask('请结合我刚才在「' + title + '」中的操作，讲解关键步骤和需要留意的地方。');
            }}
          >
            <MessageCircleQuestion size={15} />请 Agent 讲解
          </button>
        </div>
      )}
    </section>
  );
}
export function ChatActivity({ body, streaming }: { body: string; streaming: boolean }) {
  const activity = useMemo(() => (streaming ? null : readActivity(body)), [body, streaming]);
  if (!activity)
    return (
      <div className="chat-activity" role="status">
        {streaming ? '正在生成互动练习…' : '练习格式不完整，请让 Agent 重新生成。'}
      </div>
    );
  return <Card key={body} activity={activity} />;
}
