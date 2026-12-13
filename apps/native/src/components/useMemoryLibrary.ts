import { useState, useEffect, useMemo } from 'react';
import { getLocalRepository } from '../data/repository';
import { bankResetTimes } from '../data/problem-bank-round';
import { useCourseLayers } from '../lib/course-layers';
import { visibleWorkspace } from '../ai/workspace';
import { exampleMemories, practiceMemories } from '../lib/memory-links';
import type { LocalStudyMemory } from '../domain/models';
import type { CourseFilesProps } from './CourseFiles';

function hiddenAttempts(key: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export function useMemoryLibrary({
  workspace,
  wordScope,
  preview,
  chat,
  onDeleteMemory,
}: CourseFilesProps) {
  const course = workspace.course;
  const key = 'syntara.practice-memory.hidden.v1:' + wordScope;
  const [activity, setActivity] = useState<{ key: string; rows: LocalStudyMemory[] }>();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const layers = useCourseLayers(course.id);
  const visible = useMemo(() => visibleWorkspace(workspace, layers), [workspace, layers]);
  const problemIds = useMemo(() => new Set(visible.problems.map((p) => p.id)), [visible.problems]);
  const shown = preview.shown && !preview.bankPage;
  useEffect(() => {
    if (!shown || !visible.problems.length) return;
    let live = true;
    void getLocalRepository()
      .then((repo) => repo.listProblemProgress(course.id))
      .then((progress) => {
        if (live)
          setActivity({
            key,
            rows: practiceMemories(
              course.id,
              visible.problems,
              progress,
              bankResetTimes(course.id),
              hiddenAttempts(key),
            ),
          });
      })
      .catch(() => {
        if (live) setActivity(undefined);
      });
    return () => {
      live = false;
    };
  }, [shown, visible.problems, course.id, key]);
  const examples =
    import.meta.env.DEV && ['UTSG-CSC108Y', 'CSC 108'].includes(course.courseCode || course.name)
      ? exampleMemories(course.id).filter((m) => !dismissed.includes(m.id))
      : [];
  const practice =
    activity?.key === key
      ? activity.rows.filter((m) => problemIds.has(m.id.slice('practice:'.length)))
      : [];
  const memories = [
    ...examples,
    ...[...visible.memories, ...practice].sort((a, b) => b.updatedAt - a.updatedAt),
  ];
  async function remove(id: string) {
    if (examples.some((m) => m.id === id)) {
      setDismissed((old) => [...old, id]);
      return;
    }
    const row = practice.find((m) => m.id === id);
    if (!row) return onDeleteMemory(id);
    const hidden = hiddenAttempts(key);
    hidden[id.slice('practice:'.length)] = row.updatedAt;
    localStorage.setItem(key, JSON.stringify(hidden));
    setActivity(
      (current) => current && { key: current.key, rows: current.rows.filter((m) => m.id !== id) },
    );
  }
  function open(memory: LocalStudyMemory) {
    preview.show({
      kind: 'memory',
      id: 'memory:' + memory.id,
      name: memory.title || memory.text,
      memoryId: memory.id,
    });
  }
  function sources(memory: LocalStudyMemory) {
    if (memory.source === 'local-demo') return [];
    const conversation = visible.conversations.find((c) => c.id === memory.conversationId);
    const note = visible.notebooks.find((n) => n.id === memory.notebookId);
    return [
      ...(conversation
        ? [
            {
              label: '来源对话',
              title: conversation.title || '未命名聊天',
              run: () => chat.open(conversation.id),
            },
          ]
        : []),
      ...(note ? [{ label: '关联笔记', title: note.name, run: () => preview.openNote(note) }] : []),
      ...visible.problems
        .filter((p) => memory.sourceReferences.includes('problem:' + p.id))
        .map((p) => ({ label: '关联题目', title: p.title, run: () => preview.openQuestion(p) })),
    ];
  }
  return { memories, remove, open, sources };
}
export type MemoryLibrary = ReturnType<typeof useMemoryLibrary>;
