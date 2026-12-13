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

/** 手机 / 桌面端助教：流式拿回答，结束时拿到卡片（记忆、日历、课堂、练习）。 */
export async function streamNativeChat(
  payload: NativeChatPayload,
  options: {
    responseStrength?: ChatResponseStrength;
    model?: string;
    readWorkspace?: (requests: unknown) => Promise<WorkspaceResponse>;
    onReading?: () => void;
    practiceSource?: { id: string; folder: '题库' | '讲义' | '笔记' };
  },
  onDelta: (delta: string) => void,
): Promise<NativeChatResult> {
  const workspace = payload.context.workspace;
  async function answerFromWorkspace({ results: matches, images }: WorkspaceResponse) {
    if (!workspace || payload.scope === 'general') throw new Error('请先选择课程工作空间。');
    const results = matches.map(({ target: _target, ...row }) => row);
    // One bounded continuation. Reuse the original question, not the model's planning text.
    const answer = await streamNativeChat(
      {
        ...payload,
        requestId: crypto.randomUUID(),
        context: { ...payload.context, workspace: { ...workspace, results } },
        images: [...(payload.images ?? []), ...images].slice(0, 4),
      },
      { model: options.model, responseStrength: options.responseStrength },
      onDelta,
    );
    // Retain original numbering when a lookup missed. A citation can only point to
    // a row retrieved for this turn, never to an ID supplied in generated text.
    if (answer.metadata) {
      const references: NativeTeachingEvidence[] = matches.flatMap(
        ({ folder, title, target, unavailable }, index) =>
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
                  },
                },
              ],
      );
      answer.metadata.evidence = [
        ...references,
        ...(answer.metadata.evidence ?? []).filter(
          (e) => e.sourceType !== 'source' || !e.metadata?.workspaceFolder,
        ),
      ];
    }
    return answer;
  }
  if (options.practiceSource) {
    if (!options.readWorkspace || !workspace || payload.scope === 'general')
      throw new Error('请先选择课程工作空间。');
    const { id, folder } = options.practiceSource;
    options.onReading?.();
    const source = await options.readWorkspace([{ folder, query: '' }]);
    const results = source.results.filter(
      (row) => !row.unavailable && row.folder === folder && row.target?.id === id,
    );
    if (!results.length) throw new Error('没有读到当前资料，请先保存笔记或重新打开资料。');
    return answerFromWorkspace({
      results,
      images: folder === '笔记' && results.length === source.results.length ? source.images : [],
    });
  }
  const result = await runNativeChatTurn(
    {
      requestId: payload.requestId,
      idempotencyKey: payload.requestId,
      model: options.responseStrength ? undefined : options.model,
      responseStrength: options.responseStrength,
      payload,
    },
    (event) => {
      const delta = deltaOf(event);
      if (delta) onDelta(delta);
    },
  );
  const metadata = metadataOf(result.finalEvent);
  if (
    metadata?.workspaceReads &&
    payload.scope !== 'general' &&
    workspace &&
    !workspace.results &&
    options.readWorkspace
  ) {
    options.onReading?.();
    return answerFromWorkspace(await options.readWorkspace(metadata.workspaceReads));
  }
  return { text: result.text, model: result.model, metadata };
}
