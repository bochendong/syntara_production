import {
  registerWordCapture,
  takeWordPosition,
  captureWordPosition,
  restoreWordPosition,
  type WordSession,
} from '../word-session';
import { useEffect, useRef, type RefObject } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import type { EditorRefs } from './types';

export function useWordSession({
  session,
  instance,
  canvas,
  blocked,
  pasting,
  locating,
}: {
  session?: WordSession;
  instance: SuperDocInstance | null;
  canvas: EditorRefs['canvas'];
  blocked: boolean;
  pasting: RefObject<boolean>;
  locating: RefObject<boolean>;
}) {
  const composing = useRef(false);
  const lastView = useRef<WordSession['position']>(undefined);
  useEffect(() => {
    const host = canvas.current?.querySelector<HTMLElement>('.superdoc__sub-document');
    if (!instance || !host || !session) return;
    let timer: number;
    const record = () => {
      if (host.clientHeight) lastView.current = captureWordPosition(host, instance);
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = window.setTimeout(record, 100);
    };
    host.addEventListener('scroll', schedule);
    return () => {
      clearTimeout(timer);
      host.removeEventListener('scroll', schedule);
    };
  }, [instance, session, canvas]);
  useEffect(() => {
    if (!session || !instance || !canvas.current) return;
    const position = takeWordPosition(session);
    if (!position) return;
    return restoreWordPosition(canvas.current, instance, position);
  }, [instance, session, canvas]);
  useEffect(() => {
    if (!session) return;
    return registerWordCapture(session, () => {
      const root = canvas.current;

      if (
        blocked ||
        composing.current ||
        pasting.current ||
        locating.current ||
        root?.closest('.word-pane')?.querySelector('.we-mode,dialog[open]')
      )
        return null;
      const host = root?.querySelector<HTMLElement>('.superdoc__sub-document');
      if (host && instance && !host.clientHeight && lastView.current) {
        return {
          ...lastView.current,
          selection: captureWordPosition(host, instance).selection ?? lastView.current.selection,
        };
      }
      return host && instance
        ? captureWordPosition(host, instance)
        : (session.position ?? { top: 0, left: 0, fraction: 0 });
    });
  }, [session, instance, canvas, blocked, pasting, locating]);
  return (value: boolean) => {
    composing.current = value;
  };
}
