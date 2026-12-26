import { WordOpening, WordPending } from './WordOpening';
import { HandoutChoiceDialog } from './HandoutChoiceDialog';
import { useRef, type MouseEvent } from 'react';
import { ArrowUpRight, FolderOpen, LayoutGrid, List } from 'lucide-react';
import { CHAT_ATTACH_ACCEPT, chatFileKind, MAX_CHAT_FILE_BYTES } from '../data/chat-files';
import { folderTrail, isNoteFolder } from '../lib/course-files';
import { CourseFileHeader, CourseFilePath } from './CourseFileHeader';
import { CourseFileDropArea } from './CourseFileDropArea';
import type { CourseFilesProps } from './course-files/types';
import { useCourseDirectory } from './course-files/useCourseDirectory';
import { useFileListing } from './course-files/useFileListing';
import { useFileOpening } from './course-files/useFileOpening';
import { useFileTransfers } from './course-files/useFileTransfers';
import { DocumentResults } from './course-files/DocumentResults';
import { RelatedFiles } from './course-files/RelatedFiles';

export type { CourseFilesProps, StudentRecords } from './course-files/types';
export { openTemporaryFile, openSavedFile } from './course-files/useFileOpening';

export function CourseFiles(props: CourseFilesProps) {
  // A new account/course must not render the previous directory or keep its open dialogs.
  return <FileBrowser key={props.wordScope} {...props} />;
}

function FileBrowser(props: CourseFilesProps) {
  const {
    preview,
    workspace: { course },
    chat,
    layered,
    studentRecords,
    onOpenPage,
  } = props;
  const { query, setQuery, navigate, fileView, setFileView } = preview;
  const directory = useCourseDirectory(props);
  const { local, actions, folder, canManageHandouts, inHandouts, managing, notice } = directory;
  const { error, setError } = actions;
  const listing = useFileListing(props, directory);
  const {
    needle,
    handoutActions,
    docs,
    root,
    total,
    moreChats,
    directories,
    children,
    hasHidden,
    showMore,
  } = listing;
  const fileOpening = useFileOpening(props, directory);
  const { opening } = fileOpening;
  const transfers = useFileTransfers(props, directory, opening);
  const {
    fileInput,
    folderInputRef,
    progress,
    upload,
    choosing,
    setChoosing,
    convert,
    noteFolder,
    destination,
    additions,
    organizing,
    cancel,
  } = transfers;
  const courseName = course.courseCode || course.name;
  const input = useRef<HTMLInputElement>(null);
  const trail = folderTrail(folder, local);
  const title = trail.at(-1)?.name ?? courseName;
  const blankMenu = (event: MouseEvent<HTMLElement>) => {
    actions.open(event, [
      ...handoutActions.pasteActions(folder),
      ...additions,
      ...(noteFolder
        ? [
            {
              label: '打开本地文件…',
              icon: FolderOpen,
              divider: true,
              run: () => input.current?.click(),
            },
          ]
        : []),
      {
        label: fileView === 'grid' ? '列表视图' : '图标视图',
        icon: fileView === 'grid' ? List : LayoutGrid,
        run: () => setFileView(fileView === 'grid' ? 'list' : 'grid'),
      },
    ]);
  };
  return (
    <div className="cp-library" data-view={fileView} onKeyDown={handoutActions.onKeyDown}>
      {opening && (
        <>
          <WordPending />
          <WordOpening name={opening} />
        </>
      )}
      <CourseFileHeader
        navigation={preview}
        title={title}
        search={{ label: '搜索资料', value: query, onChange: setQuery }}
        badge={
          inHandouts && !canManageHandouts && <span className="cf-readonly">课程原件只读</span>
        }
      />
      {destination && (
        <input
          ref={fileInput}
          type="file"
          hidden
          multiple
          accept={CHAT_ATTACH_ACCEPT}
          disabled={!!progress}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void upload(files);
          }}
        />
      )}
      {noteFolder && (
        <input
          ref={(node) => {
            folderInputRef.current = node;
            node?.setAttribute('webkitdirectory', '');
          }}
          hidden
          multiple
          type="file"
          disabled={!!progress}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void upload(files, true);
          }}
        />
      )}
      {noteFolder && (
        <input
          hidden
          type="file"
          ref={input}
          accept=".docx,.pptx,.pdf,.md,.markdown,.txt,.csv,.json,text/*"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            const kind = chatFileKind(file);
            if (kind !== 'pdf' && kind !== 'text' && kind !== 'doc' && kind !== 'slides')
              return setError('请选择 Word (.docx)、PPT (.pptx)、PDF、Markdown 或文本文件。');
            if (!file.size || file.size > MAX_CHAT_FILE_BYTES)
              return setError('请选择非空且不超过 10 MB 的文件。');
            preview.show({
              kind,
              id: crypto.randomUUID(),
              name: file.name,
              file,
              ...(kind === 'doc' && isNoteFolder(folder) ? { initialFolder: folder } : {}),
            });
          }}
        />
      )}
      {managing &&
        choosing &&
        docs.some((item) => item.id === choosing.id && item.savedAt === choosing.savedAt) && (
          <HandoutChoiceDialog
            name={choosing.name}
            pdf={choosing.kind === 'pdf'}
            pptx={choosing.kind === 'slides'}
            onClose={() => setChoosing(undefined)}
            onGenerate={(choice) => {
              setChoosing(undefined);
              void convert(choosing, choice);
            }}
          />
        )}
      <CourseFileDropArea
        key={folder}
        folder={folder}
        folders={[...directories, ...children.map((child) => child.id)]}
        canManageHandouts={canManageHandouts}
        folderName={(id) => folderTrail(id, local).at(-1)?.name ?? courseName}
        busy={!!progress}
        onFiles={(files, target) => upload(files, false, target)}
        onError={setError}
        onContextMenu={blankMenu}
        focusOnOpen={handoutActions.focusOnOpen}
      >
        {folder === '聊天' && layered && (
          <div className="cf-scope">
            本课程教师可查看已同步的课程对话。与课程无关的内容可使用通用聊天。
          </div>
        )}
        {folder === '课堂' && studentRecords && (
          <div className="cf-scope">任课教师和课程助教可查看课堂作答。</div>
        )}
        {folder === '题库' && layered && (
          <div className="cf-scope">任课教师可查看公共题库的作答记录，帮你分析错因。</div>
        )}
        {managing && notice && (
          <div className="cf-scope" role="status">
            {notice}
          </div>
        )}
        {progress && (
          <p role="status">
            {progress}
            {organizing.current && (
              <button type="button" className="cf-cancel-ai" onClick={cancel}>
                取消整理
              </button>
            )}
          </p>
        )}
        {error && <p role="alert">{error}</p>}

        <DocumentResults
          files={props}
          directory={directory}
          listing={listing}
          opening={fileOpening}
          transfers={transfers}
        />
        <RelatedFiles files={props} listing={listing} opening={fileOpening} actions={actions} />
        {hasHidden ? (
          <button className="cf-link" type="button" onClick={showMore}>
            显示更多
          </button>
        ) : (
          moreChats && (
            <button
              type="button"
              className="cf-link"
              disabled={chat.state === 'loading'}
              onClick={chat.onLoadMore}
            >
              {chat.state === 'loading'
                ? '正在加载…'
                : chat.state === 'error'
                  ? '重试加载更早的聊天'
                  : '加载更早的聊天'}
            </button>
          )
        )}
        {(folder !== '草稿' || needle) &&
          !root &&
          !total &&
          (needle || !additions.length) &&
          !moreChats &&
          (needle || folder !== '课堂' || studentRecords) && (
            <p role="status">
              {needle
                ? '没有找到匹配的内容'
                : folder === '临时文件'
                  ? '聊天生成的练习、笔记、课堂讲解和上传的附件会出现在这里。'
                  : folder === '聊天'
                    ? '这门课还没有聊天记录。'
                    : folder === '课堂'
                      ? '暂无本课程的个人上课记录。'
                      : '这个文件夹还是空的。'}
            </p>
          )}
        {folder === '课堂' && !needle && (
          <button className="cf-link" type="button" onClick={() => onOpenPage('classroom')}>
            查看 Agent 课堂讲解
            <ArrowUpRight />
          </button>
        )}
      </CourseFileDropArea>
      <CourseFilePath
        courseName={courseName}
        trail={trail}
        navigate={navigate}
        searching={Boolean(needle)}
        summary={
          total +
          (root || folder === '题库' || (folder === '讲义' && !needle) ? ' 个文件夹' : ' 项')
        }
      />
      {actions.controls}
    </div>
  );
}
