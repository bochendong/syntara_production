'use client';

import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SyntaraMark } from '@/components/brand/syntara-mark';
import { mountSequence } from './particle-sequence';
import styles from './landing.module.css';

const study = [
  ['AI 笔记本', '把课件、PDF 或网页放进笔记本，AI 会按章节整理重点。点开引用，就能回到讲义原文。'],
  ['AI 课堂', '选一个没看懂的知识点，听一节几分钟的小课。幻灯片配有讲解和字幕，随时可以暂停提问。'],
  ['随堂提问', '比如问一句「这一步为什么能约分？」AI 会结合这门课的材料，把省略的步骤讲清楚。'],
];
const review = [
  ['学习记忆', '错题和没弄懂的知识点会变成一颗颗记忆弹珠。下次提问时，AI 会记得你曾在哪一步卡住。'],
  ['错题复习', '一段时间没复习，记忆弹珠就会慢慢起雾。挑一颗模糊的弹珠，回到对应的错题再试一次。'],
  ['学习日历', '把作业截止日期、考试和课程进度放在一起。打开日历，就知道这周该复习哪一讲。'],
];

function Topics({ items, onSelect }: { items: string[][]; onSelect: (i: number) => void }) {
  const [active, setActive] = useState(0);
  return (
    <div className={styles.topics}>
      {items.map(([label, text], i) => (
        <div key={label}>
          <button
            type="button"
            aria-expanded={i === active}
            aria-controls={label.replaceAll(' ', '')}
            onClick={() => {
              setActive(i);
              onSelect(i);
            }}
            aria-disabled={i === active}
          >
            <small>0{i + 1}</small>
            {label}
            <ArrowRight size={20} />
          </button>
          <p id={label.replaceAll(' ', '')} hidden={active !== i}>
            {text}
          </p>
        </div>
      ))}
    </div>
  );
}

function Practice({ onAnswer }: { onAnswer: (correct: boolean) => void }) {
  const [answer, setAnswer] = useState<number>();
  return (
    <>
      <p>掷一次均匀的六面骰子，点数是质数的概率是多少？</p>
      <div className={styles.answers} role="group" aria-label="选择答案">
        {['1/3', '1/2', '2/3'].map((label, i) => (
          <button
            type="button"
            key={label}
            onClick={() => {
              setAnswer(i);
              onAnswer(i === 1);
            }}
            aria-pressed={answer === i}
            data-wrong={i !== 1}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={styles.feedback} aria-live="polite">
        {answer !== undefined && (
          <>
            <strong>{answer === 1 ? '答对了。' : '再想一想。'}</strong>1 不是质数。六个点数中，只有
            2、3、5 是质数，所以概率是 3/6，也就是 1/2。
          </>
        )}
      </div>
    </>
  );
}

function jump(id: string) {
  const target = document.getElementById(id)!;
  target.focus({ preventScroll: true });
  target.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
}

export function SyntaraLanding({ googleTest = false }: { googleTest?: boolean }) {
  const loginHref = googleTest ? '/test' : '/login';
  const loginLabel = googleTest ? 'Google 登录体验' : 'SpeedUp 登录';
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof mountSequence> | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const sequence = mountSequence(canvas.current!, setPlaying, setReady);
    scene.current = sequence;
    return () => {
      sequence.dispose();
      scene.current = null;
    };
  }, []);
  const motionLabel = playing ? '暂停动画' : '播放动画';
  function controls(target: string, label: string) {
    const hero = target === 'study';
    return (
      <div className={styles.controls}>
        <button className={styles.next} data-next type="button" onClick={() => jump(target)}>
          {target === 'home' ? <ArrowUp size={17} /> : <ArrowDown size={17} />}
          {label}
        </button>
        {hero && (
          <nav className={styles.rail} aria-label="章节导航">
            {[
              ['home', '首页'],
              ['study', '笔记与课堂'],
              ['practice', '题库练习'],
              ['review', '记忆与复习'],
              ['start', '开始学习'],
            ].map(([id, name]) => (
              <button
                type="button"
                key={id}
                title={name}
                aria-label={name}
                onClick={() => jump(id)}
              />
            ))}
          </nav>
        )}
        {ready && (
          <div className={styles.actions}>
            {hero && <span>拖动旋转</span>}
            <div className={styles.lens}>
              {hero && (
                <>
                  <button
                    type="button"
                    aria-label="缩小"
                    title="缩小"
                    onClick={() => scene.current?.magnify(-0.2)}
                  >
                    <Minus size={17} />
                  </button>
                  <button
                    type="button"
                    aria-label="放大"
                    title="放大"
                    onClick={() => scene.current?.magnify(0.2)}
                  >
                    <Plus size={17} />
                  </button>
                  <button
                    type="button"
                    aria-label="重播开场"
                    title="重播开场"
                    onClick={() => scene.current?.reset(true)}
                  >
                    <RotateCcw size={15} />
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label={motionLabel}
                title={motionLabel}
                onClick={() => scene.current?.toggle()}
              >
                {playing ? (
                  <Pause size={15} fill="currentColor" />
                ) : (
                  <Play size={15} fill="currentColor" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <main className={styles.root} lang="zh-CN">
      <canvas className={styles.canvas} ref={canvas} aria-hidden />
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="Syntara 首页">
          <SyntaraMark />
          Syntara
        </Link>
        <nav aria-label="首页导航">
          <button type="button" onClick={() => jump('study')}>
            笔记与课堂
          </button>
          <button type="button" onClick={() => jump('practice')}>
            题库练习
          </button>
          <button type="button" onClick={() => jump('review')}>
            记忆与复习
          </button>
          {googleTest && <Link href="/download">下载桌面版</Link>}
        </nav>
        <Link href={loginHref} className={styles.login}>
          {loginLabel}
        </Link>
      </header>

      <section id="home" tabIndex={-1} className={styles.hero} aria-labelledby="intro-heading">
        <div className={styles.copy} data-copy>
          <div className={styles.eyebrow} aria-hidden="true">
            <i>01</i>Knowledge Tree
          </div>
          <h1 id="intro-heading">你的知识树</h1>
          <div className={styles.rule} aria-hidden="true" />
          <p>从一份讲义开始，串起笔记、练习和复习。</p>
          <Link className={styles.primary} href={loginHref}>
            进入学习空间 <ArrowUpRight size={18} />
          </Link>
        </div>
        <div
          className={styles.tree}
          data-scale="0.68"
          role="img"
          aria-label={ready ? '知识树，用方向键旋转，加减键缩放，Home 键复位' : '知识树'}
          tabIndex={ready ? 0 : undefined}
          onPointerDown={(e) => scene.current?.start(e.nativeEvent)}
          onPointerMove={(e) => scene.current?.move(e.nativeEvent)}
          onLostPointerCapture={() => scene.current?.end()}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const actions: Record<string, () => void> = {
              ArrowLeft: () => scene.current?.rotate(0.2, 0),
              ArrowRight: () => scene.current?.rotate(-0.2, 0),
              ArrowUp: () => scene.current?.rotate(0, -0.2),
              ArrowDown: () => scene.current?.rotate(0, 0.2),
              Home: () => scene.current?.reset(false),
              '+': () => scene.current?.magnify(0.2),
              '=': () => scene.current?.magnify(0.2),
              '-': () => scene.current?.magnify(-0.2),
            };
            if (Object.hasOwn(actions, e.key)) {
              e.preventDefault();
              actions[e.key]();
            }
          }}
        />
        {controls('study', '探索 Syntara')}
      </section>

      <section id="study" tabIndex={-1} className={styles.chapter} aria-labelledby="study-heading">
        <div className={styles.art} data-scale=".75" aria-hidden />
        <div className={styles.copy} data-copy>
          <span>笔记与课堂</span>
          <h2 id="study-heading">读懂一份讲义</h2>
          <Topics items={study} onSelect={(i) => scene.current?.select('study', i)} />
        </div>
        {controls('practice', '试做一道题')}
      </section>

      <section
        id="practice"
        tabIndex={-1}
        className={styles.chapter}
        aria-labelledby="practice-heading"
      >
        <div className={styles.art} data-scale=".76" aria-hidden />
        <div className={styles.copy} data-copy>
          <span>题库练习</span>
          <h2 id="practice-heading">试一道概率题</h2>
          <Practice onAnswer={(correct) => scene.current?.answer(correct)} />
        </div>
        {controls('review', '看看如何复习')}
      </section>

      <section
        id="review"
        tabIndex={-1}
        className={styles.chapter}
        aria-labelledby="review-heading"
      >
        <div className={styles.art} data-scale=".77" aria-hidden />
        <div className={styles.copy} data-copy>
          <span>记忆与复习</span>
          <h2 id="review-heading">记住每次卡住的地方</h2>
          <Topics items={review} onSelect={(i) => scene.current?.select('review', i)} />
        </div>
        {controls('start', '开始学习')}
      </section>

      <section id="start" tabIndex={-1} className={styles.closing} aria-labelledby="start-heading">
        <div className={styles.word} data-scale="2.36" aria-hidden />
        <div className={styles.copy} data-copy>
          <h2 id="start-heading">今天学的，下周还记得。</h2>
          <p>
            {googleTest
              ? '用 Google 账号登录，在浏览器里体验 Syntara。'
              : '使用 SpeedUp 账号登录后，从课程页面进入 Syntara。'}
          </p>
          <Link className={styles.primary} href={loginHref}>
            {loginLabel} <ArrowUpRight size={18} />
          </Link>
        </div>
        {controls('home', '回到顶部')}
        <footer>
          © {new Date().getFullYear()} Syntara
          {googleTest && (
            <>
              {' '}
              · <Link href="/download">下载桌面版</Link>
            </>
          )}
        </footer>
      </section>
    </main>
  );
}
