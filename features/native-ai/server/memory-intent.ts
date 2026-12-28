import { skipsSavedMemory, skipsWorkspace } from '../../../lib/chat/context-opt-out';
import type { NativeChatRequest } from './schema';

// Asking for a clarification doesn't, by itself, establish a lasting mistake.
// Keep the normal review flow for corrections, recurring difficulties and
// preferences. Reading an existing memory never needs the write tool.
export function canProposeMemory(input: NativeChatRequest) {
  const { workspace, problemCoach } = input.context;
  const question = input.messages?.at(-1)?.text ?? '';
  if (
    input.scope === 'general' ||
    workspace?.access === 'read' ||
    skipsSavedMemory(question) ||
    skipsWorkspace(question)
  )
    return false;
  if (
    /(?:不要|不用|不必|不许|别|请勿|无需|禁止)(?:再|帮我)?(?:保存|记录|记住|写入|记下)|\b(?:don['’]t|do not|never) (?:save|record|remember|store)\b/i.test(
      question,
    )
  )
    return false;
  // Older clients without a workspace keep their existing proposal flow.
  if (!workspace || problemCoach || input.images?.length || input.files?.length) return true;
  if (/^(?:请问)?(?:你还?|是否)(?:记得|记住)|\b(?:do you|can you still) remember\b/i.test(question))
    return false;
  if (
    /记住|记下来?|记录(?:一下|这|我|我的|到|为)|存入|加入记忆|保存(?:一下|这|到|为|我的?)|更新.{0,5}记忆|我(?:比较|更)?(?:喜欢|偏好|习惯)|以后(?:讲|都|先|请|能|别)|\b(?:please remember|remember (?:this|that|to|my)|save (?:this|that|my)|add .{0,24}to (?:my )?memory|i prefer|from now on|i like to)\b/i.test(
      question,
    )
  )
    return true;
  if (
    /(?:每次|反复|老是|屡次|经常|又一次|总是).{0,16}(?:搞混|混淆|弄混|错|忘|漏|卡住)|\bi (?:keep|often|always|repeatedly) (?:forget|mix|confus|miss|struggl|get stuck)/i.test(
      question,
    )
  )
    return true;
  // An attached exercise or a request to grade an attempt may expose a concrete gap.
  return /批改|帮我改错|核对我的(?:答案|作答)|\b(?:grade|mark|check) my (?:code|work|answer|submission)\b/i.test(
    question,
  );
}
