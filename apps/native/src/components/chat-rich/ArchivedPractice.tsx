import { useEffect, useRef } from 'react';
import { X, FolderOpen } from 'lucide-react';
import type { PracticeCopy } from '../../data/chat-temporary-files';
import type { StudyOptions } from './StudyWorkspace';
import { ChatRichText } from '../DeferredPanels';

export function ArchivedPractice({
  item,
  study,
  close,
}: {
  item: PracticeCopy;
  study: StudyOptions;
  close: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [item]);
  return (
    <section className="archived-practice" ref={ref}>
      <header>
        <FolderOpen size={16} />
        <strong>临时文件 · {item.name}</strong>
        <button aria-label="关闭练习" type="button" onClick={close}>
          <X size={16} />
        </button>
      </header>
      <ChatRichText text={item.text} workspace={item.sources} onOpenWorkspace={study.onSource} />
    </section>
  );
}
