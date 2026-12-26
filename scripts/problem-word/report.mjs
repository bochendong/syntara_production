const cell = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/([`\\|<>\[\]*_~])/g, '\\$1');
const table = (rows) => rows.map((row) => '| ' + row.join(' | ') + ' |').join('\n');

export function markdown({ sourceId, mode, workers, totals, results }) {
  const issues = results.filter((r) => r.code);
  const byCourse = Object.groupBy(results, (r) => r.course);
  const groups = Object.groupBy(issues, (r) => r.code);
  const lines = [
    '# 题库转 Word 检查报告',
    '数据来自 ' +
      cell(sourceId) +
      '，共 ' +
      results.length +
      ' 题，使用 ' +
      workers +
      ' 个并行工作线程。',
    mode === 'audit'
      ? '本次只做结构检查。待审题仍需确认能独立作答，未生成 Word 文件。'
      : '请只分发 students 中的作答稿。private 含平台选择题源文件与判分答案，限教师使用。',
    table([
      ['课程', '总数', '待审题', '已转', '已停', '异常'],
      ['---', '---:', '---:', '---:', '---:', '---:'],
      ...Object.entries(byCourse).map(([course, rows]) => [
        cell(course),
        rows.length,
        ...Object.keys(totals).map((s) => rows.filter((r) => r.status === s).length),
      ]),
      ['合计', results.length, ...Object.values(totals)],
    ]),
  ];
  const drafts = results.filter((r) => r.files);
  if (drafts.length)
    lines.push(
      '## 独立作答稿',
      table([
        ['原题 ID', '题名', 'Word', '审核依据'],
        ['---', '---', '---', '---'],
        ...drafts.map((r) => [
          cell(r.id),
          cell(r.title),
          '[打开作答稿](' + r.files.student + ')',
          cell(r.basis),
        ]),
      ]),
    );
  if (issues.length) {
    lines.push(
      '## 需要处理的题目',
      table([
        ['原因代码', '数量', '处理方法'],
        ['---', '---:', '---'],
        ...Object.entries(groups).map(([key, rows]) => [
          cell(key),
          rows.length,
          rows.every((r) => r.action === rows[0].action) ? cell(rows[0].action) : '见逐题明细',
        ]),
      ]),
    );
    for (const [key, rows] of Object.entries(groups)) {
      lines.push(
        '### ' + cell(key),
        table([
          ['课程', '原题 ID', '题名', '原因', '处理方法'],
          ['---', '---', '---', '---', '---'],
          ...rows.map((r) => [r.course, r.id, r.title, r.reason, r.action].map(cell)),
        ]),
      );
    }
  }
  return lines.join('\n\n') + '\n';
}
