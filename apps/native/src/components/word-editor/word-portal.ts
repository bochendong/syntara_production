import { createContext, useContext } from 'react';

// A native modal makes body-level menus inert. Keep popups in the same
// top layer as their editor, including popups nested inside other menus.
export const WordPortalHost = createContext<HTMLElement | undefined>(undefined);
export function useWordPortal() {
  return useContext(WordPortalHost);
}
