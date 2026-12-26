import { Fragment } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Users,
  FilePlus2,
  Settings,
  Plus,
  WandSparkles,
} from 'lucide-react';
import folderIcon from '../../assets/course-files/folder.png?url';
import noteIcon from '../../assets/course-files/book.svg?url';
import inkIcon from '../../assets/course-files/handwriting.svg?url';
import { FileVisual } from '../FileVisual';
import questionIcon from '../../assets/course-files/clipboard.svg?url';
import { loadWorkspaceFile, type WorkspaceRecord } from '../../data/workspace-files';
import type { LocalNotebook } from '../../domain/models';
import {
  type WorkspaceFolder,
  folderTrail,
  handoutFolder,
  courseSharingHint,
  isHandoutFolder,
} from '../../lib/course-files';
import { FileItem } from '../CourseFileHeader';
import { notebookFiles } from '../../data/workspace-chat-files';
import type { CourseFilesProps } from './types';
import type { CourseDirectory } from './useCourseDirectory';
import type { FileListing } from './useFileListing';
import type { FileTransfers } from './useFileTransfers';
import { downloadOriginal, type FileOpening } from './useFileOpening';
import { convertible } from './prepare-handout';

export function DocumentResults({
  files,
  directory,
  listing,
  opening,
  transfers,
}: {
  files: Pick<
    CourseFilesProps,
    'preview' | 'workspace' | 'fileLabels' | 'wordScope' | 'courseVisibility' | 'layered'
  >;
  directory: CourseDirectory;
  listing: FileListing;
  opening: FileOpening;
  transfers: FileTransfers;
}) {
  const {
    preview,
    workspace: { course },
    fileLabels,
    wordScope,
    courseVisibility,
    layered,
  } = files;
  const { navigate, fileView } = preview;
  const { visible, folder, local, managing, canManageHandouts, actions, changeVisibility } =
    directory;
  const { fileItem } = actions;
  const {
    handoutActions,
    needle,
    limit,
    folderDetail,
    directories,
    children,
    docs,
    notes,
    handouts,
    root,
    filesOnly,
  } = listing;
  const { readSaved, openSaved, readTab } = opening;
  const { additions, newHandouts, noteFolder, convert, setChoosing, progress } = transfers;
  const sharedCourse = courseVisibility
    ? courseVisibility === 'public'
    : layered || canManageHandouts;
  function folderAppearance(name: WorkspaceFolder) {
    if (name === '设置')
      return {
        icon: (
          <span className="cf-settings-folder" aria-hidden>
            <img src={folderIcon} alt="" draggable={false} />
            <Settings />
          </span>
        ),
      };
    const hint = sharedCourse ? courseSharingHint(name, visible) : undefined;
    if (!hint) return { icon: folderIcon };
    return {
      hint,
      icon: (
        <span className="cf-shared-folder" aria-hidden="true">
          <img src={folderIcon} alt="" draggable={false} />
          <Users size={14} />
        </span>
      ),
    };
  }
  function renderNotebook(note: LocalNotebook) {
    const entry = handoutActions.notes.find((n) => n.id === note.id);
    const original = entry?.source ?? note.id;
    const read = () => notebookFiles(course.id, original);
    return (
      <FileItem
        key={'note:' + note.id}
        {...(entry ? handoutActions.props(entry) : {})}
        {...fileItem(
          note.name,
          () => preview.openNote({ ...note, id: original }),
          read,
          entry
            ? [
                ...handoutActions.menu(entry),
                {
                  icon: Download,
                  label: '下载',
                  run: async () => {
                    const files = await read();
                    for (const file of files) {
                      const name =
                        files.length === 1
                          ? entry.name.replace(/\.md$/i, '') +
                            (file.name.match(/\.[^.]+$/)?.[0] ?? '')
                          : file.name;
                      await downloadOriginal(
                        Promise.resolve(new File([file], name, { type: file.type })),
                      );
                    }
                  },
                },
                ...handoutActions.remove(entry),
              ]
            : [],
        )}
        icon={note.kind === 'markdown' ? <FileVisual kind="markdown" name={note.name} /> : noteIcon}
      />
    );
  }
  function renderDocument(item: WorkspaceRecord) {
    const target = handoutActions.document(item);
    return (
      <FileItem
        key={item.id}
        {...(item.folder === '讲义' ? handoutActions.props(target) : {})}
        {...fileItem(
          item.name,
          () => void openSaved(item),
          () => readSaved(item),
          item.folder === '讲义'
            ? [
                ...handoutActions.menu(target),
                {
                  icon: Download,
                  label: '下载',
                  run: () => downloadOriginal(loadWorkspaceFile(wordScope, item.id, item.savedAt)),
                },
                ...(managing && convertible(item)
                  ? [
                      {
                        icon: WandSparkles,
                        label: 'AI 整理讲义',
                        run: () => setChoosing(item),
                      },
                      ...(item.kind === 'slides'
                        ? []
                        : [
                            {
                              icon: FilePlus2,
                              label: '仅套用模板',
                              run: () => convert(item, 'template'),
                            },
                          ]),
                      ...(item.kind === 'doc'
                        ? [
                            {
                              icon: FilePlus2,
                              label: '仅调整分页',
                              run: () => convert(item, 'light'),
                            },
                          ]
                        : []),
                    ]
                  : []),
                ...handoutActions.remove(target),
              ]
            : actions.documentActions(item),
        )}
        icon={item.kind === 'ink' ? inkIcon : <FileVisual kind={item.kind} name={item.name} />}
        syncLabel={fileLabels?.get(item.id)}
        detail={
          item.folder === '讲义'
            ? handoutFolder(item)
            : folderTrail(item.folder, local)
                .map((part) => part.name)
                .join(' / ')
        }
      />
    );
  }
  const addTile = !needle && additions.length > 0 && (
    <button
      type="button"
      className="cf-item"
      aria-haspopup="menu"
      onClick={(event) => actions.open(event, additions)}
    >
      <span className="cf-create-icon" aria-hidden>
        <Plus />
      </span>
      <span className="cf-label">
        <span>新增</span>
      </span>
    </button>
  );
  const noteGrid = noteFolder && fileView === 'grid';
  const noteListTile = noteFolder && !noteGrid && addTile;

  return (
    <>
      {(noteGrid || directories.length > 0 || children.length > 0) && (
        <div
          className={
            folder === '讲义' ? 'cf-items cf-folders cf-handout-folders' : 'cf-items cf-folders'
          }
        >
          {directories.map((name) => (
            <FileItem
              key={name}
              folderId={name}
              {...actions.item(name, () => navigate(name), [
                ...newHandouts(name),
                ...handoutActions.pasteActions(name),
                ...(name === '老师讲义' && managing
                  ? [
                      {
                        label: visible ? '对学生隐藏…' : '设为学生可见…',
                        icon: visible ? EyeOff : Eye,
                        run: () => changeVisibility(!!progress),
                      },
                    ]
                  : []),
              ])}
              {...folderAppearance(name)}
              singleClick={name === '设置'}
              detail={folderDetail(name)}
            />
          ))}
          {children.slice(0, limit).map((entry) => (
            <FileItem
              key={entry.id}
              folderId={entry.id}
              icon={folderIcon}
              detail={folderDetail(entry.id)}
              {...actions.item(
                entry.name,
                () => navigate(entry.id),
                noteFolder ? actions.folderActions(entry) : [],
              )}
            />
          ))}
          {noteGrid && notes.slice(0, limit).map(renderNotebook)}
          {noteGrid && docs.slice(0, limit).map(renderDocument)}
          {(noteGrid || folder === '讲义') && addTile}
        </div>
      )}
      {root && !filesOnly && preview.tabs.length > 0 && (
        <>
          <h3>已打开</h3>
          <div className="cf-items">
            {preview.tabs.map((tab) => (
              <FileItem
                key={tab.id}
                {...fileItem(
                  tab.name,
                  () => preview.show(tab),
                  () => readTab(tab),
                  actions.tabActions(tab),
                )}
                icon={
                  tab.kind === 'problem' ? (
                    questionIcon
                  ) : tab.kind === 'note' ? (
                    tab.markdown ? (
                      <FileVisual kind="markdown" name={tab.name} />
                    ) : (
                      noteIcon
                    )
                  ) : tab.kind === 'ink' ? (
                    inkIcon
                  ) : (
                    <FileVisual
                      kind={tab.kind}
                      name={tab.name}
                      thumbnail={tab.kind === 'image' ? tab.thumbnail : undefined}
                    />
                  )
                }
                dirty={preview.dirty.has(tab.id)}
              />
            ))}
          </div>
        </>
      )}
      {noteGrid ? null : isHandoutFolder(folder) ? (
        <>
          {(addTile || docs.length > 0 || handouts.length > 0) && (
            <div className="cf-items">
              {docs.slice(0, limit).map(renderDocument)}
              {handouts.slice(0, limit).map(renderNotebook)}
              {addTile}
            </div>
          )}
          {folder === '草稿' && !needle && !docs.length && !handouts.length && (
            <p className="cf-handout-empty">也可拖入文件，每份不超过 10 MB</p>
          )}
        </>
      ) : (
        <>
          {(
            [
              ['课程讲义', handouts],
              ['我的笔记', notes],
            ] as const
          ).map(
            ([heading, items]) =>
              items.length > 0 && (
                <Fragment key={heading}>
                  <h3>{heading}</h3>
                  <div className="cf-items">
                    {items.slice(0, limit).map(renderNotebook)}
                    {items === notes && !docs.length && noteListTile}
                  </div>
                </Fragment>
              ),
          )}
          {(docs.length > 0 || (noteListTile && !notes.length)) && (
            <>
              {docs.length > 0 && <h3>课程文件</h3>}
              <div className="cf-items">
                {docs.slice(0, limit).map(renderDocument)}
                {noteListTile}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
