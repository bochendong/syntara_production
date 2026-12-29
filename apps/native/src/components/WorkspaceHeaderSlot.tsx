import { createContext, useContext, type RefCallback } from 'react';

// Reader mode controls belong to the active workspace document, outside its ribbon.
export const WorkspaceDocumentHost = createContext<(id: string) => HTMLElement | null>(() => null);

export const WorkspaceHeaderHost = createContext<RefCallback<HTMLDivElement> | null>(null);

export function WorkspaceHeaderSlot() {
  const host = useContext(WorkspaceHeaderHost);
  return host ? <div className="cp-view-actions" ref={host} /> : null;
}
