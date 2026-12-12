import {
  BookOpen,
  ArrowUpRight,
  Check,
  Code2,
  FileText,
  Headphones,
  Play,
  Sparkles,
  CalendarDays,
  Network,
} from 'lucide-react';
import d from './demos.module.css';

export const features = [
  {
    key: 'notes',
    icon: BookOpen,
    label: '笔记',
    course: 'CSC148',
    color: '#93c9ff',
    lead: '上传课件，',
    title: '笔记按章整理。',
    body: '上传讲义、PDF 或网页，AI 按章节整理笔记。点开引用，就能回到老师讲过的那一页。',
  },
  {
    key: 'classroom',
    icon: Play,
    label: '课堂',
    course: 'MAT136',
    color: '#bd9aff',
    lead: '难懂的那一步，',
    title: '停下来问。',
    body: '把难点变成一节有旁白的小课。重点跟着讲解亮起，听到哪一步都能暂停提问。',
  },
  {
    key: 'problems',
    icon: Code2,
    label: '题库',
    course: 'CSC108',
    color: '#ffc188',
    lead: '写完代码，',
    title: '即刻验证。',
    body: '按章节和难度选题，在浏览器里运行代码。逐条对照测试结果，卡住了就先看提示。',
  },
  {
    key: 'memory',
    icon: Network,
    label: '学习记忆',
    course: 'CSC148',
    color: '#ffa7d4',
    lead: '顺着星图，',
    title: '找回错题。',
    body: '错题和没弄懂的概念按章节连在一起。久未复习的记忆慢慢起雾，提醒你回来看看。',
  },
  {
    key: 'calendar',
    icon: CalendarDays,
    label: '日历',
    course: 'MAT136',
    color: '#82eed1',
    lead: '考试之前，',
    title: '排好复习。',
    body: '作业、考试和复习计划都在同一张日历里。今天该做什么，打开手机或网页就知道。',
  },
] as const;

function Notes() {
  return (
    <>
      <svg className={d.filaments} viewBox="0 0 180 94" fill="none">
        {Array.from({ length: 12 }, (_, i) => (
          <path
            key={i}
            d={`M0 ${12 + i * 4} C66 ${-4 + i * 7},102 ${112 - i * 9},186 ${15 + i * 4}`}
          />
        ))}
      </svg>
      <span className={d.ribbon}>
        <Sparkles />
      </span>
      <span className={d.course}>
        <BookOpen />
        CSC148 <i />
        Python 内存模型
      </span>
      <strong>
        <span>01</span>变量与对象
      </strong>
      <span className={d.explanation}>
        执行 <code>b = a</code> 后，两个变量指向<mark>同一个列表</mark>。
      </span>
      <span className={d.diagram}>
        <svg viewBox="0 0 340 108" fill="none" strokeWidth="1.6" strokeLinecap="round">
          {[0, 1].map((i) => (
            <g key={i} transform={i ? 'translate(0 108) scale(1 -1)' : undefined}>
              <path d="M76 30 C127 30 130 47 179 47" />
              <path className={d.flow} pathLength="100" d="M76 30 C127 30 130 47 179 47" />
              <path d="m172 42 7 5 -7 5" />
              <circle cx="76" cy="30" r="2.4" />
            </g>
          ))}
        </svg>
        <code>a</code>
        <code>b</code>
        <span className={d.array}>
          <b>1</b>
          <b>2</b>
          <b>3</b>
        </span>
      </span>
      <span className={d.source}>
        <FileText />
        Lecture 01.pdf <i />第 8 页
        <span>
          查看笔记
          <ArrowUpRight />
        </span>
      </span>
    </>
  );
}

function Class() {
  return (
    <>
      <strong>换元时，为什么要换 dx？</strong>
      <span className={d.math}>
        u = x²　→　<mark>du = 2x dx</mark>
      </span>
      <span className={d.wave}>
        <Headphones />
        {Array.from({ length: 32 }, (_, i) => (
          <i
            style={{ height: 10 + ((i * 19) % 82) + '%', animationDelay: -i * 0.17 + 's' }}
            key={i}
          />
        ))}
      </span>
      <span className={d.line}>先找到表达式里和 du 对应的那一部分。</span>
    </>
  );
}

function Tests() {
  return (
    <>
      <strong>计算列表中的正数个数</strong>
      <code className={d.code}>
        <em>def</em> count_positive(nums):
        <br />　 <em>return</em> sum(n &gt; 0 for n in nums)
      </code>
      {['[−2, 0, 3]　→　1', '[1, 2, 3]　→　3', '[ ]　→　0'].map((test) => (
        <span key={test} className={d.test}>
          <Check />
          {test}
        </span>
      ))}
    </>
  );
}

function Recall() {
  return (
    <>
      <strong>今天复习什么？</strong>
      {['链表的插入', '递归的终止条件', '二叉树遍历'].map((topic, i) => (
        <span key={topic} className={d.review}>
          <i />
          {topic}
          <small>{['待复习', '待复习', '已掌握'][i]}</small>
        </span>
      ))}
    </>
  );
}

function Week() {
  return (
    <>
      <strong>期末复习计划</strong>
      <span className={d.week}>
        {['一', '二', '三', '四', '五', '六', '日'].map((day, i) => (
          <span key={day}>
            {day}
            <b>{14 + i}</b>
          </span>
        ))}
      </span>
      <span className={d.event}>09:00　　换元积分练习</span>
      <span className={d.event}>14:30　　错题回顾</span>
    </>
  );
}

const scenes = { notes: Notes, classroom: Class, problems: Tests, memory: Recall, calendar: Week };

export function Demo({ feature }: { feature: (typeof features)[number] }) {
  const Scene = scenes[feature.key];
  return (
    <span className={d.deck} data-view={feature.key} aria-hidden>
      <span className={d.sheet}>
        {feature.key !== 'notes' && (
          <span className={d.bar}>
            <feature.icon />
            {feature.course}　/　{feature.label}
            <Sparkles />
          </span>
        )}
        <Scene />
      </span>
    </span>
  );
}
