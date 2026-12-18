import { coachAllowsClassroom } from '@/lib/problem-bank/problem-coach';
import type { NativeChatRequest } from './schema';

const LECTURE_REQUEST =
  /课堂|小课|微课|讲一节|上一节|做成.{0,6}(课|讲解|幻灯片)|生成.{0,8}讲解|幻灯片|\b(?:slides?|ppt)\b|图解|配图|画图.{0,4}讲|可视化|动画|视频|\b(?:lecture|lesson)\b/i;

const DECLINED =
  /(?:不要|不用|别|不需要|无需).{0,8}(?:课堂|小课|幻灯片|讲解|图解|视频|动画|配图)|只(?:要|给|说|解释|讲).{0,5}(?:提示|答案|这一步|一句话)|\b(?:no|without|don['’]t want) (?:a )?(?:lesson|lecture|slides?|video)|\b(?:just|only) (?:a |the )?(?:hint|answer)\b/i;
const WALKTHROUGH =
  /逐步|分步|每一?步|每一?轮|怎么解|怎么做|讲解|推导|证明|没懂|不懂|再讲|讲一遍|举例说明|\b(?:step.by.step|walk me through|trace|derive|prove|explain how|explain why)\b/i;

// 只在已有回答下显示入口。提示阶段不能通过课堂提前看到完整解法。
export function shouldSuggestClassroom(input: NativeChatRequest, question: string, answer: string) {
  const coach = input.context.problemCoach;
  if (input.scope !== 'course' || (coach && !coachAllowsClassroom(coach.move))) return false;
  const text = answer.trim();
  if (!text || DECLINED.test(question) || /```(?:quiz|activity)\b/i.test(text)) return false;
  if (LECTURE_REQUEST.test(question)) return true;
  if (text.length < 80) return false;
  return (
    coach?.move === 'solution' ||
    WALKTHROUGH.test(question) ||
    (/(?:解释|原理|算法|是什么|为什么|如何|怎么|\b(?:explain|how|why|what is)\b)/i.test(question) &&
      (text.length >= 240 ||
        /```steps|(?:^|\n)\s*(?:2[.)、]|第二步|第 2 步)|\|\s*:?-{3}/m.test(text)))
  );
}
