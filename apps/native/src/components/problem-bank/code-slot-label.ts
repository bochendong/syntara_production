// Hints belong to the Word overlay. Keep the source, slot IDs, and draft
// template key unchanged when the learner switches languages mid-answer.
const captions = new Map([
  ['Write at least two correct doctest examples', '写出至少两个正确的 doctest 示例'],
  ['Complete the function body', '补全函数体'],
  ['Complete this expression', '补全表达式'],
  ['Parameter type', '参数类型'],
  ['Return type', '返回值类型'],
  [
    'Write the description and at least two doctest examples',
    '写出函数说明和至少两个 doctest 示例',
  ],
  ['Complete this example output', '填写示例输出'],
  ['Write the function body', '实现函数体'],
  ['initial min', '初始最小值'],
  ['continue condition', '继续循环的条件'],
  ['new min condition', '更新最小值的条件'],
  ['update value', '更新后的值'],
  ['body', '函数体'],
  ['pop index', 'pop 的索引'],
  ['int target', '整数目标'],
  ['int source', '整数来源'],
  ['extend argument', 'extend 的参数'],
  ['str target', '字符串目标'],
  ['str source', '字符串来源'],
  ['Complete this blank', '填写此空'],
  ['Write one line of Python', '写一行 Python 代码'],
  ['Write one statement', '写一条语句'],
  ['Your expression', '输入表达式'],
  ['Use slicing', '使用切片'],
  ['One line of code', '写一行代码'],
  ['Your code', '在这里写代码'],
  ['Save a reference to the list', '保存该列表的引用'],
  ['Same object?', '是否为同一对象？'],
  ['Outer list check', '检查外层列表'],
  ['Inner list check', '检查内层列表'],
  ['Assertion', '断言'],
  ['Arrange the blocks here', '在此排列代码块'],
  ['Inside the loop', '循环内'],
  ['After the loop', '循环后'],
  ['Arrange the lines here', '在此排列代码行'],
  ['Part (a)', '第 (a) 问'],
  ['One expression using HIDDEN', '写一个用到 HIDDEN 的表达式'],
  ['Add your expect calls and explanatory comments here', '在此添加 expect 调用和解释性注释'],
]);
export function codeSlotLabel(value: string | undefined, locale: 'en-US' | 'zh-CN') {
  if (!value) return value;
  const zh = locale === 'zh-CN';
  const pair = value.split(' / ');
  const han = (s: string) => /\p{Script=Han}/u.test(s);
  if (pair.length === 2 && han(pair[0]) !== han(pair[1])) return pair.find((t) => han(t) === zh);
  if (!zh) {
    if (value === '填写示例输出') return 'Complete this example output';
    if (value === '实现函数体') return 'Write the function body';
    return value;
  }
  return (
    captions.get(value) ??
    value
      .replace(/^Implement (\w+)$/, '实现 $1')
      .replace(/^Complete blank (\d+)$/, '第 $1 空')
      .replace(/^Write expect\(\.\.\.\) tests for (\w+)$/, '为 $1 编写 expect(...) 测试')
  );
}
