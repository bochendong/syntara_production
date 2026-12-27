import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import folderIcon from '../assets/course-files/folder.png?url';
import { workspaceLocation, listWorkspaceFolders } from '../data/workspace-files';
import {
  fileLocations,
  wordSaveLocations,
  isHandoutFolder,
  documentFilename,
  type WorkspaceFileKind,
  type CourseFolder,
  type HandoutFolder,
} from '../lib/course-files';

export type WorkspaceEditorProps = {
  readOnly?: boolean;
  syncLabel?: string;
  workspaceTime?: number;
  onSavedCopy?: (id: string, file: File, folder: CourseFolder, handout?: HandoutFolder) => void;
  id: string;
  name: string;
  file?: File;
  wordScope: string;
  courseName: string;
  initialFolder?: CourseFolder;
  newHandout?: HandoutFolder;
  onSaved: (folder: CourseFolder, handout?: HandoutFolder) => void;
  active: boolean;
  dirty: boolean;
  onDirty: (id: string, dirty: boolean) => void;
  onRename: (id: string, name: string) => void;
};

export type SaveTarget = {
  name: string;
  folder: CourseFolder;
  handout?: HandoutFolder;
  copy?: boolean;
};
type Location = { id: CourseFolder | HandoutFolder; name: string };
type Props = {
  canManageHandouts?: boolean;
  saveAs?: boolean;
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
  onSave: (destination: SaveTarget) => void;
};

export default function WorkspaceSaveDialog({
  scope,
  canManageHandouts,
  saveAs,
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
  const word = canManageHandouts !== undefined;
  const [handout, setHandout] = useState<HandoutFolder>('学生讲义');
  const [original, setOriginal] = useState<Location['id'] | null>(null);
  const [folder, setFolder] = useState<Location['id'] | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const labelFor = (id: Location['id']) => locations.find((entry) => entry.id === id)?.name;
  const selected =
    folder && isHandoutFolder(folder) ? folder : folder === '讲义' ? handout : undefined;
  const copying = !!(word && saveAs && original);
  const title = saveAs ? '另存为' : '保存到工作空间';
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector('input')?.select();

    let active = true;
    Promise.all([workspaceLocation(scope, id), listWorkspaceFolders(scope)]).then(
      ([location, local]) => {
        if (!active) return;
        const section = location?.draft
          ? '草稿'
          : location?.teacherHandout
            ? '老师讲义'
            : '学生讲义';
        setHandout(section);
        const current = location?.folder ?? null;
        const here = word && current === '讲义' ? section : current;
        setOriginal(here);
        const entries = word
          ? wordSaveLocations(local, canManageHandouts)
          : fileLocations(local, current);
        setLocations(entries);
        const preferred = here ?? newHandout ?? initialFolder;
        setFolder(entries.find((entry) => entry.id === preferred)?.id ?? '笔记');
        if (word && saveAs && current) setLabel(initialName.slice(0, 87) + ' 副本');
      },
      () => {
        if (active) setLoadFailed(true);
      },
    );
    return () => {
      active = false;
      node.close();
    };
  }, [scope, id, initialFolder, newHandout, word, canManageHandouts, saveAs, initialName]);

  return (
    <dialog
      className="word-insert word-save"
      ref={dialog}
      aria-label={title}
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
          if (folder && !busy && locations.some((item) => item.id === folder))
            onSave({
              name: documentFilename(label, kind),
              folder: isHandoutFolder(folder) ? '讲义' : folder,
              handout: word ? selected : undefined,
              copy: copying,
            });
        }}
      >
        <header>
          <h3>{title}</h3>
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
                : selected
                  ? selected === '草稿'
                    ? '保存到「草稿」，学生不可见。'
                    : selected === '老师讲义'
                      ? '保存到「老师讲义」，学生能否查看取决于文件夹设置。'
                      : '保存到「学生讲义」并同步后，本课程学生可见。'
                  : copying
                    ? '创建独立副本，原文件保持不变。'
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
