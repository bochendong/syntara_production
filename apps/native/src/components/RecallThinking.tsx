import './recall-thinking.css';

export interface ThinkingRecall {
  messageId: string;
  hasHandouts: boolean;
  hasMemories: boolean;
  readingWorkspace?: boolean;
}

function thinkingLabel(recall?: ThinkingRecall | null) {
  if (recall?.readingWorkspace) return '正在查阅工作空间';
  if (recall?.hasHandouts && recall.hasMemories) return '正在参考讲义和学习记忆';
  if (recall?.hasHandouts) return '正在参考讲义';
  if (recall?.hasMemories) return '正在回顾学习记忆';
  return '正在思考';
}

/** 聊天首页纸飞机的小尺寸版本，查阅资料时只更新文字。 */
export function RecallThinking({ recall }: { recall?: ThinkingRecall | null }) {
  return (
    <p className="recall-thinking" role="status">
      <svg viewBox="0 0 28 22" aria-hidden="true" focusable="false">
        <g stroke="#7498ea" strokeWidth="1.4" strokeLinecap="round">
          <path className="recall-trail" d="M2 13.5l6-1.5" />
          <path className="recall-trail" d="M5 18l5-2" />
        </g>
        <g className="recall-plane">
          <path fill="#91caff" d="M6 8L26 3L13.5 11Z" />
          <path fill="#405fce" d="M13.5 11L26 3L12.5 16.5Z" />
          <path fill="#92b5ff" d="M12.5 16.5L15 11.5L18.5 13Z" />
          <path fill="#5089f6" d="M15 11.5L26 3L20.5 16Z" />
        </g>
      </svg>
      <span>{thinkingLabel(recall)}</span>
    </p>
  );
}
