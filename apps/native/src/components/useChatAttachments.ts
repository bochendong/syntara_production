import { useCallback, useMemo, useRef, useState } from 'react';
import {
  MAX_CHAT_FILES,
  MAX_CHAT_FILE_BYTES,
  prepareChatFile,
  type PendingChatFile,
} from '../data/chat-files';
import {
  MAX_CHAT_IMAGES,
  isChatImageFile,
  prepareChatImage,
  type PendingChatImage,
} from '../data/chat-images';
import { fileDigest } from '../lib/file-digest';

type Attachment = {
  file: File;
  digest: string;
  name: string;
  size: number;
  item: PendingChatFile | PendingChatImage;
};

export function useChatAttachments() {
  const [pending, setPending] = useState<Attachment[]>([]);
  const [preparing, setPreparing] = useState(false);
  const current = useRef(pending);
  const queue = useRef(Promise.resolve());
  const generation = useRef(0);

  const update = useCallback((items: Attachment[]) => {
    current.current = items;
    setPending(items);
  }, []);
  const reset = useCallback(
    (items: Attachment[] = []) => {
      generation.current++;
      queue.current = Promise.resolve();
      setPreparing(false);
      update(items);
    },
    [update],
  );
  const remove = (id: string) => update(current.current.filter((entry) => entry.item.id !== id));

  // Serialize paste, drop and picker events. Check original bytes before image compression
  // and before reserving a slot, including when React hasn't rendered the previous batch.
  const add = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      const draft = generation.current;
      setPreparing(true);
      const errors: string[] = [];
      const batch = queue.current.then(async () => {
        for (const file of files) {
          if (generation.current !== draft) return;
          try {
            const image = isChatImageFile(file);
            if (!image && file.size > MAX_CHAT_FILE_BYTES)
              throw new Error('“' + file.name + '”超过 10 MB。');
            const digest = await fileDigest(await file.arrayBuffer());
            if (generation.current !== draft) return;
            if (current.current.some((entry) => entry.digest === digest)) continue;
            const count = current.current.filter(({ item }) =>
              image ? !('kind' in item) : 'kind' in item,
            ).length;
            if (count >= (image ? MAX_CHAT_IMAGES : MAX_CHAT_FILES)) {
              errors.push(
                image
                  ? '一次最多发送 ' + MAX_CHAT_IMAGES + ' 张图片。'
                  : '一次最多发送 ' + MAX_CHAT_FILES + ' 个文件。',
              );
              continue;
            }
            const item = image ? await prepareChatImage(file) : await prepareChatFile(file);
            if (generation.current !== draft) return;
            update([...current.current, { file, digest, name: file.name, size: file.size, item }]);
          } catch (error) {
            errors.push(error instanceof Error ? error.message : '附件读取失败');
          }
        }
      });
      queue.current = batch;
      await batch;
      if (queue.current === batch) setPreparing(false);
      if (generation.current === draft && errors.length)
        throw new Error([...new Set(errors)].join('\n'));
    },
    [update],
  );

  const images = useMemo(
    () => pending.flatMap(({ item }) => ('kind' in item ? [] : [item])),
    [pending],
  );
  const files = useMemo(
    () => pending.flatMap(({ item }) => ('kind' in item ? [item] : [])),
    [pending],
  );
  return { pending, images, files, add, remove, reset, preparing };
}
