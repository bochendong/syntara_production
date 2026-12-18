/** 同一个课堂只读一次。自动刷新跳过忙碌周期，手动刷新等在途请求结束后读最新数据。 */
export function createTeachReader<T>(
  load: () => Promise<T>,
  accept: (next: T) => void,
  fail: (cause: unknown) => void,
) {
  let pending: Promise<void> | null = null;
  let revision = 0;

  // 写操作或切换课堂只让旧结果失效，不能提前释放在途请求。
  function invalidate() {
    revision++;
  }

  async function read(current: number, previous: Promise<void> | null) {
    if (previous) await previous;
    if (current !== revision) return;
    try {
      const next = await load();
      if (current === revision) accept(next);
    } catch (cause) {
      if (current === revision) fail(cause);
    }
  }

  async function reload() {
    const request = read(++revision, pending);
    pending = request;
    await request;
    if (pending === request) pending = null;
  }

  function poll() {
    if (!pending) void reload();
  }

  return { reload, poll, invalidate };
}
