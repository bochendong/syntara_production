export class WorkspaceApiError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 413,
    message: string,
  ) {
    super(message);
  }
}
export function invalid(): never {
  throw new WorkspaceApiError(400, '无效的文件或版本。');
}
export function forbidden(): never {
  throw new WorkspaceApiError(403, '无权访问该工作空间或更改课程讲义。');
}
export function conflict(): never {
  throw new WorkspaceApiError(409, '文件版本已变化，请同步后再操作。');
}
