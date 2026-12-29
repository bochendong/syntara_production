import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { InlineCode } from '../../../../lib/code';
import { codeSlotTemplateFor } from '../../../../lib/problem-bank/code-slots';
import { PythonCell, QuestionCode } from '../components/WordPython';
import { useWordPython } from '../components/useWordPython';
import { CodeSlots } from '../../../../lib/code/slots';
import { ChatRichText } from '../components/chat-rich/ChatRichText';
import '../tailwind.css';
import '../components/marble-tokens.css';
import '../styles.css';
import '../components/problem-bank/word-code-answer.css';
import './code-preview.css';

if (!import.meta.env.DEV || !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname))
  throw new Error('仅供本机开发预览。');

// Exercise the real entry points on the same short lesson, with no saved course or chat.
const sample = `values = [2, 5, 8, 3]
total = 0
for n in values:
    if n % 2 == 0:
        total += n
print("偶数和", total)`;
const question = codeSlotTemplateFor({
  template:
    'def sum_even(values):\n    total = 0\n    for n in values:\n        if {{condition}}:\n            total += {{value}}\n    return total',
  slots: [
    { id: 'condition', kind: 'expr' },
    { id: 'value', kind: 'expr' },
  ],
})!;
const chat = [
  '把循环写成一行，运行后对比两种写法的结果。',
  '~~~python',
  'values = [2, 5, 8, 3]',
  'print("偶数和", sum(n for n in values if n % 2 == 0))',
  '~~~',
].join('\n');
function Example() {
  const book = useWordPython([{ id: 'try', code: sample, lines: true, wrap: true }]);
  const [draft, write] = useState('');
  return (
    <main className="code-preview">
      <article>
        <header>
          <strong>CSC 108</strong> <span>列表与循环</span>
          <small>课堂练习</small>
        </header>
        <section className="wl-exercise">
          <h2>讲义示例</h2>
          <p>
            遍历 <InlineCode code="[2, 5, 8, 3]" className="problem-rich-inline-code" />
            ，只累加偶数。
          </p>
          <QuestionCode cell={{ id: 'example', code: sample, lines: true, wrap: true }} />
        </section>
        <section>
          <h2>Word 代码块</h2>
          <p>
            把 <InlineCode code="8" className="problem-rich-inline-code" /> 改为奇数，再运行一次。
          </p>
          <PythonCell book={book} cell={book.cells[0]} />
        </section>
        <section className="word-response-body">
          <h2>题库填空</h2>
          <p>补全函数，让它返回列表中所有偶数的和。</p>
          <div className="word-code-answer">
            <CodeSlots locale="zh-CN" template={question} value={draft} onChange={write} />
          </div>
        </section>
        <section>
          <h2>聊天</h2>
          <ChatRichText text={chat} />
        </section>
      </article>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Example />);
