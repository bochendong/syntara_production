import { useEffect, useRef, useState } from 'react';
import { Sparkles, Play } from 'lucide-react';
import { paperPlan, changeRequest, proposeActivity, trainGraph } from '../../../../lib/paper-plan';
import type { Slot } from '../data/teaching-paper';
import { LessonBlock, MathText } from './LessonBlock';
import type { TeachingActivity } from '../data/teaching';
import './paper.css';

type Candidate = { activity: TeachingActivity; summary: string; plain: boolean };
export function PaperAgent({
  scope,
  slot,
  selection,
  prose,
  accept,
  disabled,
}: {
  scope: string;
  slot: Slot;
  selection: string;
  prose?: string;
  accept: (slot: Slot, plain: boolean, rewrite: boolean) => void;
  disabled: boolean;
}) {
  const [rewrite, setRewrite] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [proposal, setProposal] = useState<Candidate>();
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const current = proposal?.activity ?? (slot.id ? slot.activity : null);
  const insertion = !slot.id;
  const position = insertion ? slot.at + slot.count : slot.at;
  const motion = current?.kind === 'plot' && current.motion;
  function cancel() {
    request.current?.abort();
    setWorking(false);
  }
  async function generate() {
    const controller = new AbortController();
    request.current = controller;
    setWorking(true);
    setError('');
    try {
      const input = changeRequest.safeParse({
        instruction,
        selection: rewrite ? prose : selection,
        rewrite,
        previousText:
          proposal?.plain && proposal.activity.kind === 'steps'
            ? proposal.activity.steps[0]
            : undefined,
        current: proposal?.plain ? null : current,
      });
      if (!input.success) throw Error('选区过长或内容无效，请缩小范围后重试。');
      const { paperPlanner } = await import('../data/workspace-cloud');
      const raw = await paperPlanner(scope, controller.signal)(input.data);
      controller.signal.throwIfAborted();
      const plan = paperPlan.parse(raw);
      if (rewrite) {
        if (plan.operation !== 'rewrite' || !plan.text.trim() || /[\r\n\t$]/.test(plan.text))
          throw Error('未返回可用的普通段落，原文已保留。');
        setProposal({
          activity: { kind: 'steps', steps: [plan.text], prompt: '', initial: 1 },
          summary: plan.summary,
          plain: true,
        });
      } else {
        const activity = proposeActivity(plan, input.data.current);
        setProposal({ summary: plan.summary, activity, plain: plan.operation === 'explain' });
      }
      setInstruction('');
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : '无法生成建议，请稍后重试。');
    } finally {
      if (!controller.signal.aborted) setWorking(false);
    }
  }
  return (
    <div className="paper-agent">
      <div className="pa-heading">
        <Sparkles size={17} />
        讲义助手
      </div>
      <div className="pa-hint">
        {rewrite
          ? '仅改写第 ' + position + ' 段'
          : insertion
            ? position
              ? '在第 ' + position + ' 段后新增，保留原文'
              : '在正文开头新增'
            : '修改第 ' + (position + 1) + ' 段的互动'}{' '}
        · 仅在确认后写入待发布稿
      </div>
      {prose && (
        <div className="pa-actions">
          <button
            disabled={working || !!proposal}
            aria-pressed={!rewrite}
            onClick={() => setRewrite(false)}
          >
            段后新增
          </button>
          <button
            disabled={working || !!proposal}
            aria-pressed={rewrite}
            onClick={() => setRewrite(true)}
          >
            改写这一段
          </button>
        </div>
      )}
      {rewrite ? (
        <div className="pa-original">
          <strong>原文</strong>　{prose}
        </div>
      ) : (
        selection && (
          <details>
            <summary>查看引用内容</summary>
            <div>{selection}</div>
          </details>
        )
      )}
      <label>
        教学要求
        <textarea
          disabled={working}
          rows={2}
          maxLength={1200}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder={
            rewrite
              ? '例如，保留原意，改成适合第一次接触导数的学生阅读的表述'
              : motion
                ? '例如，放慢列车，在第 2 秒停留 5 秒'
                : current?.kind === 'answer'
                  ? '例如，在题目下留六行作答空间'
                  : '例如，用火车演示瞬时速度，或把这道题拆成三步推导'
          }
        />
      </label>
      <div className="pa-actions">
        {insertion && !rewrite && !proposal && !working && (
          <button
            onClick={() => {
              setError('');
              setProposal({
                activity: trainGraph(),
                plain: false,
                summary: '本地模板 · 新增火车例题，使用 s(t) = 2t²，未调用 AI。',
              });
            }}
          >
            <Play size={14} />
            试用列车样例
          </button>
        )}
        {working ? (
          <button onClick={cancel}>取消生成</button>
        ) : (
          <button
            className="wl-primary"
            disabled={!instruction.trim() || disabled}
            onClick={() => void generate()}
          >
            {proposal ? '继续修改' : '生成建议'}
          </button>
        )}
      </div>
      <div className="pa-hint">
        {working
          ? '正在生成，可随时取消…'
          : '生成会将要求、引用内容和当前互动发给平台 AI，使用账号额度。'}
      </div>
      {error && <div role="alert">{error}</div>}
      {proposal && (
        <>
          <div className="pa-summary">
            <strong>修改预览</strong>　{proposal.summary}
            {motion && (
              <div>
                播放速度　{{ normal: '正常', slow: '慢速', fast: '快速' }[motion.pace]}　·　第 2
                秒停留 {motion.hold} 秒
              </div>
            )}
          </div>
          <div className="wl-preview">
            {proposal.plain && proposal.activity.kind === 'steps' ? (
              <MathText text={proposal.activity.steps[0]} />
            ) : (
              <LessonBlock key={JSON.stringify(proposal.activity)} activity={proposal.activity} />
            )}
          </div>
          <div className="pa-actions">
            <button
              disabled={working || disabled}
              onClick={() => {
                setProposal(undefined);
                setError('');
              }}
            >
              放弃建议
            </button>
            <button
              className="wl-primary"
              disabled={working || disabled}
              onClick={() =>
                accept(
                  insertion
                    ? { at: position, count: 0, activity: proposal.activity }
                    : { ...slot, activity: proposal.activity },
                  proposal.plain,
                  rewrite,
                )
              }
            >
              确认写入草稿
            </button>
          </div>
        </>
      )}
    </div>
  );
}
