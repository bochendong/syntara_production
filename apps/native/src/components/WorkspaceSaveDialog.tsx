import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import folderIcon from '../assets/course-files/folder.png?url';
import { workspaceLocation, listWorkspaceFolders } from '../data/workspace-files';
import {
  fileLocations,
  documentFilename,
  type WorkspaceFileKind,
  type CourseFolder,
  type HandoutFolder,
} from '../lib/course-files';

export type WorkspaceEditorProps = {
  readOnly?: boolean;
  syncLabel?: string;
  id: string;
  name: string;
  file?: File;
  wordScope: string;
  courseName: string;
  initialFolder?: CourseFolder;
  newHandout?: HandoutFolder;
  onSaved: (folder: CourseFolder) => void;
  active: boolean;
  dirty: boolean;
  onDirty: (id: string, dirty: boolean) => void;
  onRename: (id: string, name: string) => void;
};

type Props = {
  scope: string;
  kind?: WorkspaceFileKind;
  id: string;
  course: string;
  initialName: string;
  newHandout?: HandoutFolder;
  initialFolder?: CourseFolder;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onSave: (destination: { name: string; folder: CourseFolder }) => void;
};

export default function WorkspaceSaveDialog({
  scope,
  kind = 'doc',
  id,
  course,
  initialName,
  newHandout,
  initialFolder,
  busy,
  error,
  onCancel,
  onSave,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [label, setLabel] = useState(initialName);
  const [draft, setDraft] = useState(newHandout === '草稿');
  const [teacherHandout, setTeacherHandout] = useState(newHandout === '老师讲义');
  const [original, setOriginal] = useState<CourseFolder | null>(null);
  const [folder, setFolder] = useState<CourseFolder | null>(newHandout ? '讲义' : null);
  const [locations, setLocations] = useState<ReturnType<typeof fileLocations>>(() =>
    newHandout ? [{ id: '讲义', name: newHandout }] : fileLocations([]),
  );
  const labelFor = (id: CourseFolder) => locations.find((entry) => entry.id === id)?.name;
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector('input')?.select();
    if (newHandout) return () => node.close();
    let active = true;
    Promise.all([workspaceLocation(scope, id), listWorkspaceFolders(scope)]).then(
      ([location, local]) => {
        if (!active) return;
        const current = location?.folder ?? null;
        setDraft(!!location?.draft);
        setTeacherHandout(!!location?.teacherHandout);
        setOriginal(current);
        const entries = fileLocations(local, current);
        setLocations(entries);
        setFolder(current ?? entries.find((entry) => entry.id === initialFolder)?.id ?? '笔记');
      },
      () => {
        if (active) setLoadFailed(true);
      },
    );
    return () => {
      active = false;
      node.close();
    };
  }, [scope, id, initialFolder, newHandout]);

  return (
    <dialog
      className="word-insert word-save"
      ref={dialog}
      aria-label="保存到工作空间"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's')
          event.preventDefault();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (folder && !busy) onSave({ name: documentFilename(label, kind), folder });
        }}
      >
        <header>
          <h3>保存到工作空间</h3>
        </header>
        <fieldset disabled={busy}>
          <div className="wsd-name">
            <input
              aria-label="文件名"
              value={label}
              placeholder={documentFilename('', kind).replace(/\.docx$/, '')}
              maxLength={90}
              onChange={(event) => setLabel(event.target.value)}
            />
            {kind === 'doc' && <span>.docx</span>}
          </div>
          <div className="wsd-course">{course}</div>
          <div role="radiogroup" aria-label="保存位置">
            {locations.map(({ id, name }) => (
              <label key={id} className="wsd-row">
                <input
                  type="radio"
                  name="folder"
                  value={id}
                  checked={folder === id}
                  disabled={!folder}
                  onChange={() => setFolder(id)}
                />
                <img src={folderIcon} alt="" width="26" />
                {name}
                {original === id && <small>当前位置</small>}
                {folder === id && <Check aria-hidden size={16} />}
              </label>
            ))}
          </div>
          {loadFailed || error ? (
            <span role="alert">{error || '无法读取保存位置，请取消后重试。'}</span>
          ) : (
            <span role="status">
              {!folder
                ? '正在读取保存位置…'
                : folder === '讲义'
                  ? draft
                    ? '保存到「草稿」，学生不可见。'
                    : teacherHandout
                      ? '保存到「老师讲义」，学生能否查看取决于文件夹设置。'
                      : '保存到「学生讲义」并同步后，本课程学生可见。'
                  : original && original !== folder
                    ? '保存后将从「' + labelFor(original) + '」移到「' + labelFor(folder) + '」。'
                    : '文档先保存到本机，已登录的平台课程会同步。'}
            </span>
          )}
        </fieldset>
        <footer>
          <button type="button" disabled={busy} onClick={onCancel}>
            取消
          </button>
          <button type="submit" disabled={!folder || busy}>
            {busy ? '正在保存…' : '保存'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
