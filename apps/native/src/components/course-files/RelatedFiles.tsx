import { useRef, type DragEvent, type MouseEvent } from 'react';
import { Download, ArrowUpRight, ChevronRight, NotebookPen, Trash2 } from 'lucide-react';
import { FileVisual, attachmentName } from '../FileVisual';
import questionIcon from '../../assets/course-files/clipboard.svg?url';
import classroomIcon from '../../assets/course-files/calendar.svg?url';
import { readChatFile } from '../../data/chat-temporary-files';
import type { NativeClassroomSession } from '../../data/platform-api-client';
import { classSessionLabel } from '../../lib/class-session-label';
import { sessionProgress } from '../../lib/course-files';
import { FileItem, useFileActivation } from '../CourseFileHeader';
import { conversationFiles, markdownFile, temporaryFiles } from '../../data/workspace-chat-files';
import type { CourseFilesProps, StudentRecords } from './types';
import type { CourseDirectory } from './useCourseDirectory';
import type { FileListing } from './useFileListing';
import type { FileOpening } from './useFileOpening';
import { downloadOriginal } from './useFileOpening';

const chatTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function RelatedFiles({
  files,
  listing,
  opening,
  actions,
}: {
  files: Pick<
    CourseFilesProps,
    'preview' | 'wordScope' | 'chatLabels' | 'chat' | 'onDeleteMemory' | 'studentRecords'
  >;
  listing: FileListing;
  opening: FileOpening;
  actions: CourseDirectory['actions'];
}) {
  const { wordScope, preview, chatLabels, chat, onDeleteMemory, studentRecords } = files;
  const { fileItem } = actions;
  const { archived, generated, uploads, exercises, recall, records, chats, limit } = listing;
  const { openTemporary, openSaved, readSaved, readProblem } = opening;
  return (
    <>
      {archived.length > 0 && (
        <>
          <h3>练习、附件与讲解</h3>
          <div className="cf-items">
            {archived.slice(0, limit).map((row) => (
              <FileItem
                key={row.id}
                {...fileItem(
                  row.name,
                  () => void openTemporary(row),
                  () => temporaryFiles(wordScope, row),
                  row.kind === 'lecture' || row.kind === 'practice'
                    ? []
                    : [
                        {
                          icon: Download,
                          label: '下载原件',
                          run: () => downloadOriginal(readChatFile(wordScope, row)),
                        },
                      ],
                )}
                icon={
                  row.kind === 'practice' ? (
                    <NotebookPen size={36} color="#236bc7" />
                  ) : row.kind === 'lecture' ? (
                    classroomIcon
                  ) : (
                    <FileVisual kind={row.kind} name={row.name} thumbnail={row.thumbnail} />
                  )
                }
                detail={
                  (row.kind === 'practice'
                    ? '互动练习'
                    : row.kind === 'lecture'
                      ? '课堂讲解'
                      : '聊天上传') +
                  ' · ' +
                  chatTime.format(row.savedAt)
                }
                syncLabel={chatLabels?.get(row.id)}
              />
            ))}
          </div>
        </>
      )}
      {generated.length > 0 && (
        <>
          <h3>聊天生成的笔记</h3>
          <div className="cf-items">
            {generated.slice(0, limit).map((doc) => (
              <FileItem
                key={doc.id}
                {...fileItem(
                  doc.name,
                  () => void openSaved(doc),
                  () => readSaved(doc),
                )}
                icon={<FileVisual name={doc.name} kind="doc" />}
                detail={'笔记 · ' + chatTime.format(doc.savedAt)}
              />
            ))}
          </div>
        </>
      )}
      {uploads.length > 0 && (
        <>
          <h3>待发送</h3>
          <div className="cf-items">
            {uploads.slice(0, limit).map(({ item: file, file: original }) => (
              <FileItem
                key={file.id}
                {...fileItem(
                  attachmentName(file),
                  () => preview.openAttachment(file),
                  async () => [original],
                )}
                icon={
                  <FileVisual
                    name={file.name}
                    kind={'kind' in file ? file.kind : 'image'}
                    thumbnail={'thumbnailDataUrl' in file ? file.thumbnailDataUrl : undefined}
                  />
                }
              />
            ))}
          </div>
        </>
      )}
      {exercises.length > 0 && (
        <>
          <h3>题库 · {exercises.length}</h3>
          <div className="cf-items">
            {exercises.slice(0, limit).map((question) => (
              <FileItem
                key={question.id}
                {...fileItem(
                  question.title,
                  () => preview.openQuestion(question),
                  () => readProblem(question.id),
                )}
                icon={questionIcon}
              />
            ))}
          </div>
        </>
      )}
      {recall.length > 0 && (
        <>
          <h3>记忆 · {recall.length}</h3>
          <div className="cf-items">
            {recall.slice(0, limit).map((memory) => {
              const name =
                (memory.source === 'local-demo' && !memory.title.includes('（示例）')
                  ? '示例 · '
                  : '') + (memory.title || memory.text);
              const id = 'memory:' + memory.id;
              const props = fileItem(
                name,
                () =>
                  preview.show({
                    kind: 'memory',
                    id,
                    name,
                    memoryId: memory.id,
                  }),
                async () => markdownFile(name, memory.text),
                [
                  {
                    label: '删除记忆…',
                    icon: Trash2,
                    divider: true,
                    run: () =>
                      actions.prompt({
                        title: '删除这条记忆？',
                        description:
                          memory.source === 'practice-progress'
                            ? '从本机记忆列表移除，原作答保留。再次提交后可能生成新记录。'
                            : '「' + name + '」将从本课程的学习记忆中移除，原聊天将保留。',
                        confirm: '删除',
                        destructive: true,
                        submit: async () => {
                          await onDeleteMemory(memory.id);
                          if (preview.tabs.some((tab) => tab.id === id)) preview.close(id);
                        },
                      }),
                  },
                ],
              );
              return (
                <FileItem
                  key={memory.id}
                  {...props}
                  singleClick
                  icon={<FileVisual kind="memory" name={name} />}
                  detail={memory.title ? memory.text : undefined}
                />
              );
            })}
          </div>
        </>
      )}
      {studentRecords && records.length > 0 && (
        <>
          <h3>我的课堂 · {records.length}</h3>
          <div className="cf-items">
            {records.slice(0, limit).map((session) => (
              <SessionRecord
                key={session.id}
                session={session}
                open={studentRecords.openSession}
                {...fileItem(
                  classSessionLabel(session),
                  () => studentRecords.openSession(session.id),
                  async () =>
                    markdownFile(
                      classSessionLabel(session),
                      [
                        classSessionLabel(session),
                        sessionProgress(session),
                        ...session.items.map(
                          (item) =>
                            item.title +
                            ' · ' +
                            (item.myStatus ? statuses[item.myStatus] : '未作答'),
                        ),
                      ].join('\n\n'),
                    ),
                )}
              />
            ))}
          </div>
        </>
      )}
      {chats.length > 0 && (
        <>
          <h3>聊天 · {chats.length}</h3>
          <div className="cf-items cf-chats">
            {chats.slice(0, limit).map((conversation) => {
              const title = conversation.title.trim() || '未命名聊天';
              const time = chatTime.format(conversation.updatedAt);
              const props = fileItem(
                title,
                () => chat.open(conversation.id),
                () => conversationFiles(conversation.id, title),
                [
                  {
                    label: '删除聊天…',
                    icon: Trash2,
                    divider: true,
                    run: () => chat.remove(conversation),
                  },
                ],
              );
              return (
                <FileItem
                  key={conversation.id}
                  {...props}
                  singleClick
                  current={chat.activeId === conversation.id}
                  icon={<FileVisual kind="chat" name={title} />}
                  detail={time}
                />
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

const statuses = {
  pending: '待批改',
  passed: '答对',
  failed: '未答对',
  partial: '部分正确',
  error: '批改异常',
} as const;

function SessionRecord({
  session,
  open,
  onContextMenu,
  onDragStart,
}: {
  onDragStart?: (event: DragEvent<HTMLElement>) => void;
  onContextMenu: (e: MouseEvent<HTMLElement>) => void;
  session: NativeClassroomSession;
  open: StudentRecords['openSession'];
}) {
  const record = useRef<HTMLDetailsElement>(null);
  const activation = useFileActivation(() => {
    if (record.current) record.current.open = !record.current.open;
  });
  return (
    <details ref={record} className="cf-record" onContextMenu={onContextMenu}>
      <summary {...activation} draggable={!!onDragStart} onDragStart={onDragStart}>
        <img alt="" src={classroomIcon} draggable={false} />
        <span className="cf-label">
          {classSessionLabel(session)}
          <small>
            {session.status === 'live'
              ? '上课中'
              : new Date(session.startedAt).toLocaleDateString('zh-CN')}{' '}
            · {sessionProgress(session)}
          </small>
        </span>
        <ChevronRight />
      </summary>
      <div>
        <small>{[session.className, session.teacherName].filter(Boolean).join(' · ')}</small>
        {session.items.map((item) => (
          <div className="cf-attempt" key={item.id}>
            <span>{item.title}</span>
            <small>
              {item.myAttempts > 0 && item.myAttempts + ' 次 · '}
              {item.myStatus ? statuses[item.myStatus] : '未作答'}
            </small>
          </div>
        ))}
        <button className="cf-link" type="button" onClick={() => open(session.id)}>
          打开课堂
          <ArrowUpRight />
        </button>
        <button className="cf-link" type="button" aria-haspopup="menu" onClick={onContextMenu}>
          更多操作
        </button>
      </div>
    </details>
  );
}
