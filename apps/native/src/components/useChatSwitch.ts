import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { preparingChatTabs, type ChatTab, type Desk } from '../lib/chat-desk-layout';

type Select = (desk: Desk) => Desk;
type Request = {
  prepared: (key: number) => void;
  tabs: ChatTab[];
  conversationId: string;
};

// Prepare the actual panels, with their final React keys, while the current desk stays visible.
// Reapply the selection to the latest desk so a late save or stream update isn't rolled back.
export function useChatSwitch(
  desk: Desk,
  setDesk: Dispatch<SetStateAction<Desk>>,
  compact: boolean,
) {
  const [request, setRequest] = useState<Request | null>(null);
  const [reveal, setReveal] = useState<{ keys: number[]; kind: 'course' | 'chat' }>();
  const generation = useRef(0);
  const cancel = useCallback(() => {
    generation.current++;
    setRequest(null);
  }, []);

  function begin(conversationId: string, select: Select) {
    const tabs = preparingChatTabs(desk[0], select(desk)[0], compact);
    if (!tabs.length) {
      cancel();
      setDesk(select);
      return;
    }
    const version = ++generation.current;
    const keys = tabs.map((t) => t.key);
    const remaining = new Set(keys);
    const kind = tabs[0].courseId === desk[0].tabs[0].courseId ? 'chat' : 'course';
    setRequest({
      conversationId,
      tabs,
      prepared(key) {
        if (version !== generation.current || !remaining.delete(key) || remaining.size) return;
        setReveal({ keys, kind });
        setDesk(select);
        setRequest(null);
      },
    });
  }

  const tabs = desk.flatMap((layout) => layout.tabs);
  for (const item of request?.tabs ?? []) {
    if (!tabs.some((t) => t.key === item.key)) tabs.push(item);
  }
  return { tabs, begin, cancel, request, reveal };
}
