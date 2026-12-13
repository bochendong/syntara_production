const types = new Map(
  Object.entries({
    blanks: '填空',
    predict: '预测输出',
    debug: '找错行',
    derive: '分步推导',
    flashcards: '记忆卡',
    order: '排序',
    match: '配对',
    truth: '真值表',
    table: '数据表',
    plot: '函数图像',
    structure: '数据结构',
    experiment: '随机实验',
    map: '知识图谱',
    ink: '手写答题',
    oral: '口头复述',
  }),
);
export function readActivity(body: string) {
  if (body.length > 24000) return null;
  try {
    const data: Record<string, unknown> = JSON.parse(body);
    const kind = data?.kind;
    if (typeof kind !== 'string' || !types.has(kind)) return null;
    if (
      (kind === 'ink' || kind === 'oral') &&
      (typeof data.question !== 'string' ||
        !data.question.trim() ||
        data.question.trim().length > 2000)
    )
      return null;
    const title =
      typeof data.title === 'string' && data.title.trim()
        ? data.title.trim().slice(0, 90)
        : types.get(kind)!;
    return { kind, title, data, category: types.get(kind)! };
  } catch {
    return null;
  }
}
