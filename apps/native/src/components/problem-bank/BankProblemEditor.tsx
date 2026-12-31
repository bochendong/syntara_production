import { useEffect, useState } from 'react';
import { getManagedProblemGroups, getNativeProblems } from '../../data/platform-api-client';
import type { LocalProblem } from '../../domain/models';
import { ProblemEditor, type ProblemGroupTargets } from '../CourseContentEditor';
import { CourseModal } from '../CourseModal';
import '../course-content-manager.css';
import './bank-problem-editor.css';

type Props = { courseId: string; id: string; close: () => void };

export default function BankProblemEditor({ courseId, id, close }: Props) {
  const [source, setSource] = useState<{ problem: LocalProblem; targets: ProblemGroupTargets }>();
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    // The learning projection omits answers and can lag an existing draft.
    Promise.all([getNativeProblems(courseId, undefined, true), getManagedProblemGroups(courseId)])
      .then(([snapshot, targets]) => {
        const problem = snapshot.problems.find((row) => row.id === id && row.courseId === courseId);
        if (!problem || problem.status === 'archived') throw Error('题目已变更，请重新打开题库。');
        if (active) setSource({ problem, targets });
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : '无法读取题目。');
      });
    return () => {
      active = false;
    };
  }, [courseId, id]);
  const leave = () => {
    if (!dirty || window.confirm('放弃未保存的修改，返回做题？')) close();
  };
  return (
    <CourseModal title="编辑题目" subtitle="保存到草稿，发布后更新题库" onClose={leave}>
      <div className="bank-problem-editor">
        {error ? (
          <p role="alert">{error}</p>
        ) : source ? (
          <ProblemEditor
            returnMode="做题"
            courseId={courseId}
            {...source}
            onDirty={setDirty}
            onClose={leave}
            onSaved={() => setDirty(false)}
          />
        ) : (
          <p role="status">正在打开题目…</p>
        )}
      </div>
    </CourseModal>
  );
}
