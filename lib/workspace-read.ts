import { z } from 'zod';

// Shared by the model tool, transport and device. No filesystem paths, course
// identifiers or account selectors are accepted from a tool call.
export const workspaceFolder = z.enum([
  '讲义',
  '笔记',
  '题库',
  '错题本',
  '记忆',
  '课堂',
  '聊天',
  '临时文件',
]);
export const workspaceRequest = z
  .object({
    folder: workspaceFolder,
    query: z
      .string()
      .trim()
      .max(160)
      .describe('关键词。按编号读取、列当前目录或读取当前打开的资料时传空字符串。'),
    list: z
      .boolean()
      .optional()
      .describe('讲义、笔记、临时文件列目录。提供关键词时在目录下递归找文件名。'),
    id: z
      .string()
      .regex(/^[df][1-9][0-9]{0,6}$/)
      .optional()
      .describe('本轮返回的文件编号 f… 或目录编号 d…。不能猜编号。'),
    page: z
      .number()
      .int()
      .min(1)
      .max(10000)
      .optional()
      .describe('从 1 开始的 PDF、PPT、图像或手写页码。'),
    offset: z
      .number()
      .int()
      .min(0)
      .max(100000000)
      .optional()
      .describe('续读时照抄 nextOffset，目录也支持分页。'),
  })
  .strict();

export const indexedRequest = workspaceRequest.extend({
  related: z
    .array(z.string().trim().min(1).max(80))
    .max(5)
    .optional()
    .describe(
      '讲义、笔记、临时文件全文检索。query 为核心概念，这里填同义表达、中英文术语或典型代码，精确检索填空数组。',
    ),
});

export const profileRequest = indexedRequest.extend({
  overview: z
    .boolean()
    .optional()
    .describe(
      '讲义、笔记、临时文件概览。列目录或按主题检索时附加摘要、章节、知识点、先修要求、关联资料和判题记录。也可单独指定文件 id。',
    ),
});

export const folderSegment = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (name) => name !== '.' && name !== '..' && !/[/\\\p{Cc}\p{Cf}]/u.test(name),
    '请输入单个文件夹名称',
  );
export const workspaceMoves = z
  .array(
    z
      .object({
        id: z.string().regex(/^f[1-9]\d{0,6}$/),
        folders: z
          .array(folderSegment)
          .max(6)
          .describe('相对于笔记根目录的目标目录名数组，空数组代表根目录。缺少的目录将新建。'),
      })
      .strict(),
  )
  .min(1)
  .max(12);

const fragment = z
  .string()
  .min(1)
  .max(3000)
  .refine((s) => Boolean(s.trim()) && !/[\p{Cc}]/u.test(s.replace(/[\n\t\r]/g, '')));
const handle = z.string().regex(/^f[1-9]\d{0,6}$/);
export const workspaceEdit = z
  .object({
    id: handle,
    original: fragment.describe('照抄已读正文里唯一的原文片段，Word 仅限同一段落。'),
    replacement: fragment.describe('替换后的完整片段，保留必要的缩进和标点。'),
  })
  .strict();
export const workspaceRename = z
  .object({ id: handle, name: folderSegment.describe('包含原扩展名的新文件名，不能带路径。') })
  .strict();
export const workspaceLocation = z.object({
  editable: z.enum(['doc', 'text']).optional(),
  overview: z.boolean().optional(),
  movable: z
    .array(z.string().regex(/^f[1-9]\d{0,6}$/))
    .max(30)
    .optional(),
  list: z.boolean().optional(),
  query: z.string().max(160).optional(),
  id: z.string().max(10).optional(),
  path: z.string().max(600),
  page: z.number().int().positive().optional(),
  pages: z.number().int().positive().optional(),
  offset: z.number().int().nonnegative().optional(),
  nextOffset: z.number().int().positive().optional(),
  imageNumber: z.number().int().min(1).max(4).optional(),
});
// Teaching mode exposes one read-only virtual file, never an account selector.
export const teachingRequest = profileRequest.extend({
  folder: workspaceFolder.or(z.literal('学生')),
});
export type WorkspaceRequest = z.infer<typeof teachingRequest>;
export type WorkspaceLocation = z.infer<typeof workspaceLocation>;
