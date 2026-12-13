import {
  watchChatFiles,
  readPractice,
  type PracticeCopy,
  type TemporaryFile,
} from '../src/data/chat-temporary-files';
import { useEffect, useState } from 'react';
import { BookOpen, FileText, ChevronRight } from 'lucide-react';
import {
  watchDirectory,
  loadWorkspaceFile,
  type WorkspaceRecord,
} from '../src/data/workspace-files';
import { decodeNotebook } from '../src/lib/ink-notebook';
import { redrawInk, INK_WIDTH, INK_HEIGHT } from '../src/data/handwriting-draft';
import { wordText } from '../src/ai/workspace-word';
import type { Preview, Source } from '../src/components/WorkspaceFrame';
import lessonUrl from '../src/assets/word-example.docx?url';
import '../src/components/course-preview.css';

export const sampleScope = JSON.stringify(['local-preview', 'csc108']);
const sampleName = '二分查找 · 课堂笔记';
const lesson: Source = { id: 'binary-search', name: sampleName, kind: 'note' };

export async function sampleMaterial(source: Source) {
  if (source.kind === 'ink') {
    const { pages } = await decodeNotebook(
      source.id,
      await loadWorkspaceFile(sampleScope, source.id),
    );
    const canvas = document.createElement('canvas');
    canvas.width = INK_WIDTH;
    canvas.height = INK_HEIGHT;
    const ctx = canvas.getContext('2d')!;
    redrawInk(ctx, pages[0].strokes);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return {
      text: '手写笔记第 1 页，见附图。',
      images: [
        {
          name: 'ink.jpg',
          mimeType: 'image/jpeg' as const,
          dataBase64: canvas.toDataURL('image/jpeg', 0.86).split(',')[1],
        },
      ],
    };
  }
  return { text: await sampleText(source) };
}

async function sampleText(source: Source) {
  if (source.kind === 'note') {
    const blob = new Blob([
      Uint8Array.from(atob(lessonUrl.split(',')[1]), (char) => char.charCodeAt(0)),
    ]);
    return wordText(blob);
  }
  return wordText(await loadWorkspaceFile(sampleScope, source.id));
}
export async function openSample(preview: Preview, id: string) {
  if (id === lesson.id) return preview.show(lesson);
  const file = await loadWorkspaceFile(sampleScope, id);
  preview.show({
    id,
    file,
    name: file.name,
    kind: file.type === 'application/json' ? 'ink' : 'doc',
  });
}

export function LiveFiles({
  preview,
  restore,
}: {
  preview: Preview;
  restore: (item: PracticeCopy) => void;
}) {
  const [error, setError] = useState('');
  const [practice, setPractice] = useState<TemporaryFile[]>([]);
  useEffect(() => {
    const watcher = watchChatFiles(sampleScope).subscribe({
      next: (items) => setPractice(items.filter((r) => r.kind === 'practice')),
      error: () => setError('无法读取练习。'),
    });
    return () => watcher.unsubscribe();
  }, []);

  const [files, setFiles] = useState<WorkspaceRecord[]>([]);
  const current = preview.tabs.find((tab) => tab.id === preview.active);
  useEffect(() => {
    const watcher = watchDirectory(sampleScope).subscribe({
      next: (dir) => setFiles(dir.documents),
      error: () => setError('无法打开本机笔记。'),
    });
    return () => watcher.unsubscribe();
  }, []);
  return (
    <div className="live-files">
      {error && <p role="alert">{error}</p>}
      {current ? (
        <>
          <small>CSC 108　/　{current.kind === 'note' ? '讲义 · 示例' : '笔记 · 本机'}</small>
          <h3>{current.name}</h3>
          <LivePaper key={current.id} current={current} />
        </>
      ) : (
        <>
          <h3>CSC 108</h3>
          <h4>临时文件 · 本机</h4>
          {practice.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() =>
                void readPractice(sampleScope, row).then(restore, () => setError('练习不可用。'))
              }
            >
              <FileText size={18} />
              <span>{row.name}</span>
              <ChevronRight size={15} />
            </button>
          ))}
          {!practice.length && <p>聊天生成的互动练习会自动保留在这里。</p>}
          <h4>讲义 · 示例</h4>
          <button type="button" onClick={() => preview.show(lesson)}>
            <BookOpen size={18} />
            <span>{sampleName}</span>
            <ChevronRight size={15} />
          </button>
          <h4>笔记 · 本机</h4>
          {files.map((file) => (
            <button
              key={file.id}
              type="button"
              onClick={() =>
                void openSample(preview, file.id).catch(() => setError('文件已不可用。'))
              }
            >
              <FileText size={18} />
              <span>{file.name}</span>
              <ChevronRight size={15} />
            </button>
          ))}
          {!files.length && <p>在「练习」中选择一项，保存后可在这里查看。</p>}
        </>
      )}
    </div>
  );
}

function LivePaper({ current }: { current: Source }) {
  const [text, setText] = useState('');
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void sampleMaterial(current).then(
      (t) => {
        if (alive) {
          setText(t.text);
          if (t.images) setImage('data:image/jpeg;base64,' + t.images[0].dataBase64);
        }
      },
      () => {
        if (alive) setError('无法读取文件。');
      },
    );
    return () => {
      alive = false;
    };
  }, [current]);
  return error ? (
    <p role="alert">{error}</p>
  ) : (
    <div className="live-paper">
      {image ? <img style={{ width: '100%' }} src={image} alt="手写笔记" /> : text}
    </div>
  );
}
