import { type WordSession } from './word-session';
import { useEffect, useRef, useState } from 'react';
import '@superdoc/react/style.css';

import type { WordEditorProps } from './word-editor/types';
import { DocumentEditor } from './word-editor/DocumentEditor';
import { HandoutEditor } from './word-editor/HandoutEditor';
import { preparedFiles } from './word-editor/useWordDocument';

import './word-editor.css';

export { DocumentEditor };

export default function WordEditor(props: WordEditorProps) {
  const [session, setSession] = useState<WordSession>(() => ({}));
  const keep = props.resident !== false || props.active || props.dirty;
  const [sleeping, sleep] = useState(!keep);
  const [source, setSource] = useState(props.file);
  if (keep && sleeping) sleep(false);
  useEffect(
    () => () => {
      if (source) preparedFiles.delete(source);
    },
    [source],
  );
  useEffect(() => {
    if (keep || sleeping) return;
    let timer: number;
    const release = () => {
      const view = session.capture?.();
      if (view === null) {
        timer = window.setTimeout(release, 1000);
        return;
      }
      if (view) session.position = view;
      if (session.saved) setSource(session.saved);
      sleep(true);
    };
    // Delay eviction only for an already mounted recent editor. Never wake a sleeping one.
    timer = window.setTimeout(release, props.quickReturn ? 12000 : 0);
    return () => clearTimeout(timer);
  }, [keep, sleeping, session, props.quickReturn]);
  if (sleeping) return null;
  return (
    <MountedWordEditor
      key={source?.lastModified}
      {...props}
      session={session}
      file={source}
      reloadFile={(next) => {
        setSession({ saved: next });
        props.onRename(props.id, next.name);
        setSource(next);
      }}
    />
  );
}
function MountedWordEditor(props: WordEditorProps) {
  const [startPreview, setStartPreview] = useState(false);
  const readAction = useRef<() => void>(null);
  if (props.id.startsWith('handout:') && !props.newHandout)
    return <HandoutEditor {...props} startPreview={startPreview} />;
  if (props.newHandout && props.canManageHandouts && !props.readOnly)
    return (
      <DocumentEditor
        {...props}
        readAction={readAction}
        readLesson={() => readAction.current?.()}
        onCommit={() => setStartPreview(true)}
      />
    );
  return <DocumentEditor {...props} />;
}
