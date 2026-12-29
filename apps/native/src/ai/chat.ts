import type { ChatResponseStrength } from '../data/ai-client';
import { runNativeChatTurn, type NativePlatformStreamEvent } from '../data/platform-api-client';
import type { NativeMessageMetadata, NativeTeachingEvidence } from '../domain/teaching';
import type { NativeChatPayload, NativeChatSurface, WorkspaceResponse } from './types';

export interface NativeChatResult {
  text: string;
  model: string | null;
  metadata?: NativeMessageMetadata;
}

/** 手机竖屏 = phone；iPad（含 iPadOS 伪装成 Mac 的 UA）= tablet；其余 = desktop。 */
export function detectChatSurface(phoneLayout: boolean): NativeChatSurface {
  if (phoneLayout) return 'phone';
  if (typeof navigator === 'undefined') return 'desktop';
  const ipad =
    /iPad/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return ipad || /Android/.test(navigator.userAgent) ? 'tablet' : 'desktop';
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

// related: [] requests exact full-text search, unlike an omitted related field.
function freshReads(raw: unknown, seen: Set<string>) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 4) return raw;
  const fresh = raw.filter((value) => {
    const item = record(value);
    if (!item) return true;
    const {
      folder,
      query,
      id,
      list = false,
      offset = 0,
      page,
      related,
      overview = false,
      ...rest
    } = item;
    const key = JSON.stringify([
      folder,
      query,
      id,
      list,
      offset,
      page,
      Array.isArray(related) ? [...related].sort() : related,
      overview,
      rest,
    ]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return fresh.length ? fresh : null;
}

function deltaOf(event: NativePlatformStreamEvent): string | null {
  if (event.event !== 'text_delta') return null;
  const delta = record(event.data)?.delta;
  return typeof delta === 'string' ? delta : null;
}

function metadataOf(finalEvent: unknown): NativeMessageMetadata | undefined {
  let current = record(finalEvent);
  if (record(current?.data)) current = record(current?.data);
  const metadata = record(record(current?.assistantMessage)?.metadata);
  return metadata ? (metadata as NativeMessageMetadata) : undefined;
}

/** 手机 / 桌面端 Agent：流式拿回答，结束时拿到卡片（记忆、日历、课堂、练习）。 */
export async function streamNativeChat(
  payload: NativeChatPayload,
  options: {
    signal?: AbortSignal;
    responseStrength?: ChatResponseStrength;
    model?: string;
    readWorkspace?: (
      requests: unknown,
      budget: { imageSlots: number; resultSlots: number },
    ) => Promise<WorkspaceResponse>;
    onReading?: () => void;
    practiceSource?: { id: string; folder: '题库' | '讲义' | '笔记' | '临时文件' };
  },
  onDelta: (delta: string) => void,
  runTurn = runNativeChatTurn,
): Promise<NativeChatResult> {
  const { signal } = options;
  signal?.throwIfAborted();
  const workspace = payload.context.workspace;
  const canRead =
    options.readWorkspace && workspace && payload.scope !== 'general' && !workspace.results;
  const matches: WorkspaceResponse['results'] = [];
  const images = [...(payload.images ?? [])];
  let remaining = canRead ? Math.min(5, workspace.readsLeft ?? 1) : 0;
  const turns: NonNullable<NativeMessageMetadata['modelTurns']> = [];
  const seen = new Set<string>();
  const excerpts = new Set<string>();
  const budget = () => ({ imageSlots: 4 - images.length, resultSlots: 16 - matches.length });
  if (options.practiceSource) {
    if (!canRead || !options.readWorkspace) throw new Error('请先选择课程工作空间。');
    const { id, folder } = options.practiceSource;
    options.onReading?.();
    const source = await options.readWorkspace([{ folder, query: '' }], budget());
    matches.push(
      ...source.results.filter(
        (row) => !row.unavailable && row.folder === folder && row.target?.id === id,
      ),
    );
    if (!matches.length) throw new Error('没有读到当前资料，请先保存笔记或重新打开资料。');
    if (folder !== '题库' && matches.length === source.results.length)
      images.push(...source.images.slice(0, budget().imageSlots));
    remaining = 0;
  }

  for (;;) {
    signal?.throwIfAborted();
    // Only send numbered excerpts and turn-local handles. Keep navigation IDs on device.
    const input =
      matches.length && workspace
        ? {
            ...payload,
            requestId: crypto.randomUUID(),
            images: [...images],
            context: {
              ...payload.context,
              workspace: {
                ...workspace,
                readsLeft: remaining,
                results: matches.map(({ target: _target, ...row }) => row),
              },
            },
          }
        : payload;
    const result = await runTurn(
      {
        requestId: input.requestId,
        idempotencyKey: input.requestId,
        model: options.responseStrength ? undefined : options.model,
        responseStrength: options.responseStrength,
        payload: input,
      },
      (event) => {
        const delta = deltaOf(event);
        if (delta && !signal?.aborted) onDelta(delta);
      },
      signal,
    );
    signal?.throwIfAborted();
    const metadata = metadataOf(result.finalEvent);
    if (metadata?.model) turns.push(metadata.model);
    if (metadata && turns.length > 1) metadata.modelTurns = turns;
    if (metadata?.workspaceReads && remaining && options.readWorkspace) {
      const requests = freshReads(metadata.workspaceReads, seen);
      if (requests === null) {
        remaining = 0;
        continue;
      }
      options.onReading?.();
      const limits = budget();
      const response = await options.readWorkspace(requests, limits);
      if (
        !response.results.length ||
        response.results.length > limits.resultSlots ||
        response.images.length > limits.imageSlots
      )
        throw new Error('工作空间返回的资料数量异常，请重新提问。');
      for (const row of response.results) {
        const key = JSON.stringify({
          ...row,
          target: row.target && { ...row.target, paragraph: undefined },
          location: row.location && { ...row.location, query: undefined },
        });
        if (excerpts.has(key)) continue;
        excerpts.add(key);
        matches.push(row);
      }
      images.push(...response.images);
      remaining--;
      if (!budget().resultSlots) remaining = 0;
      continue;
    }
    if (metadata && matches.length) {
      // Keep numbering stable across batches and misses. Never trust a model-supplied link.
      const references: NativeTeachingEvidence[] = matches.flatMap(
        ({ folder, title, target, unavailable, location }, index) =>
          unavailable
            ? []
            : [
                {
                  sourceType: 'source' as const,
                  title,
                  sourceId: target?.id,
                  metadata: {
                    workspaceFolder: folder,
                    workspaceKind: target?.kind ?? 'folder',
                    workspaceNumber: index + 1,
                    courseId: payload.course.id,
                    ...(location?.page ? { workspacePage: location.page } : {}),
                    ...(target?.paragraph ? { workspaceParagraph: target.paragraph } : {}),
                  },
                },
              ],
      );
      metadata.evidence = [
        ...references,
        ...(metadata.evidence ?? []).filter(
          (e) => e.sourceType !== 'source' || !e.metadata?.workspaceFolder,
        ),
      ];
    }
    return { text: result.text, model: result.model, metadata };
  }
}
