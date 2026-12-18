import { ChevronDown, ShieldCheck } from 'lucide-react';
import type { WorkspaceAgentAccess } from '../ai/types';

export function AgentAccessPicker({
  value,
  onChange,
}: {
  value: WorkspaceAgentAccess;
  onChange: (value: WorkspaceAgentAccess) => void;
}) {
  return (
    <label
      className="composer-access"
      title="Agent 对讲义、题面和作答记录仅有读取权限。修改个人笔记、记忆和日历需要逐次确认。"
    >
      <ShieldCheck size={15} aria-hidden />
      <span aria-hidden>Agent · {value === 'confirm' ? '修改需确认' : '只读'}</span>
      <ChevronDown size={13} aria-hidden />
      <select
        aria-label="Agent 工作空间权限"
        value={value}
        onChange={(event) => onChange(event.target.value === 'confirm' ? 'confirm' : 'read')}
      >
        <option value="read">Agent · 只读</option>
        <option value="confirm">Agent · 修改需确认</option>
      </select>
    </label>
  );
}
