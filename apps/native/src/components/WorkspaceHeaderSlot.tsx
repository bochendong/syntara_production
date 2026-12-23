import { createContext, useContext, type RefCallback } from 'react';

export const WorkspaceHeaderHost = createContext<RefCallback<HTMLDivElement> | null>(null);

export function WorkspaceHeaderSlot() {
  const host = useContext(WorkspaceHeaderHost);
  return host ? <div className="cp-view-actions" ref={host} /> : null;
}
