'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  Download,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { SyntaraMark } from '@/components/brand/syntara-mark';
import { animateSky } from './sky';
import { courses } from './courses';
import s from './orbit.module.css';

import { features, Demo } from './demos';
import { Constellation, stations } from './constellation';
import { Dawn } from './dawn';

const showcase = process.env.NEXT_PUBLIC_HOME_SHOWCASE_URL || '/home-showcase/home-showcase.html';

function Stars() {
  return (
    <div aria-hidden className={s.stars}>
      {Array.from({ length: 113 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 73.1257) % 100) + '%',
            top: ((i * i * 3.517) % 100) + '%',
            opacity: 0.16 + (i % 7) * 0.095,
            animationDelay: -(i % 13) * 0.4 + 's',
          }}
        />
      ))}
    </div>
  );
}

function Planet({ advance }: { advance: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const planet = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (stage.current && planet.current && ring.current)
      return animateSky(stage.current, planet.current, ring.current);
  }, []);
  return (
    <div className={s.stage} ref={stage}>
      <canvas className={s.planet} ref={planet} />
      <canvas ref={ring} className={s.ring} />
      <button
        className={s.planetHit}
        type="button"
        onClick={advance}
        aria-label="点击星球切换课程"
      />
    </div>
  );
}

function Quiz({ index, select }: { index: number; select: (i: number) => void }) {
  const course = courses[index];
  const [answers, setAnswers] = useState<Record<number, number | undefined>>({});
  const choice = answers[index];
  const setChoice = (i?: number) => setAnswers((previous) => ({ ...previous, [index]: i }));
  const map = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLButtonElement | null>(null);
  // Feedback can move the map below the quiz on phones. Measure after layout.
  useLayoutEffect(() => {
    const target = map.current;
    const button = source.current;
    if (!target || !button || choice === undefined) return;
    source.current = null;
    const bounds = target.getBoundingClientRect();
    const start = button.getBoundingClientRect();
    target.style.setProperty('--from-x', start.right - 24 - bounds.left + 'px');
    target.style.setProperty('--from-y', start.top + start.height / 2 - bounds.top + 'px');
    target.dataset.flying = 'true';
    return () => {
      delete target.dataset.flying;
    };
  }, [choice, index]);
  const good = choice === course.correct;
  const resolved = choice !== undefined;
  return (
    <div className={s.exercise}>
      <div className={s.questions}>
        <div className={s.kicker}>
          <Sparkles size={16} />
          学习记忆
        </div>
        <h2 id="memory-title">
          一道题，<span>一颗记忆星。</span>
        </h2>
        <div className={s.quiz}>
          <div className={s.quizTitle}>
            <b>{course.code}</b>
            <span>{course.topic}</span>
            <small>示例题</small>
          </div>
          <h3 key={course.code} aria-live="polite">
            {course.prompt}
          </h3>
          <div className={s.options}>
            {course.answers.map((answer, i) => (
              <button
                type="button"
                key={answer}
                disabled={resolved}
                data-result={resolved && choice === i ? (good ? 'yes' : 'no') : undefined}
                onClick={(event) => {
                  source.current = event.currentTarget;
                  setChoice(i);
                }}
              >
                <span>{'ABC'[i]}</span>
                {answer}
                {choice === i && (good ? <Check size={17} /> : <X size={17} />)}
              </button>
            ))}
          </div>
          <div aria-live="polite" className={s.feedback}>
            {resolved ? (
              <>
                <strong>{good ? '答对了！' : '再想一想。'}</strong>
                {course.why}
                <button type="button" onClick={() => setChoice()}>
                  <RotateCcw size={14} />
                  再试一次
                </button>
              </>
            ) : (
              '选一个答案，看它在星图上亮起。'
            )}
          </div>
        </div>
      </div>
      <div className={s.system}>
        <div ref={map} className={s.map} data-result={resolved ? (good ? 'yes' : 'no') : 'ready'}>
          <Constellation />
          {stations.map(([x, y], i) => {
            const other = index === i + 1 ? 0 : i + 1;
            const entry = courses[other];
            const status =
              answers[other] === undefined
                ? '待点亮'
                : answers[other] === entry.correct
                  ? '已掌握'
                  : '待复习';
            return (
              <button
                key={i}
                type="button"
                className={s.starCourse}
                data-status={status}
                aria-label={entry.code + ' ' + entry.name + ' · ' + status}
                style={
                  {
                    left: x / 6 + '%',
                    top: y / 5 + '%',
                    '--size': i % 3 === 0 ? 1.4 : i % 2 === 0 ? 0.85 : 1,
                  } as CSSProperties
                }
                onClick={() => select(other)}
              >
                {entry.code}
              </button>
            );
          })}
          <div className={s.mapLabel} aria-live="polite">
            {course.code}
            {resolved && (good ? ' · 已掌握' : ' · 待复习')}
          </div>
          {resolved && (
            <div className={s.comet} aria-hidden>
              {Array.from({ length: 16 }, (_, i) => (
                <i style={{ '--i': i } as CSSProperties} key={i} />
              ))}
            </div>
          )}
        </div>
        <div className={s.legend}>
          点星球换课<span>待复习</span>
          <span>已掌握</span>
        </div>
      </div>
    </div>
  );
}

function Tour() {
  const [index, setIndex] = useState(0);
  const feature = features[index];
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = preview.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        el.dataset.playing = String(entry.isIntersecting);
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [open, setOpen] = useState(false);
  function openDemo() {
    setOpen(true);
    dialog.current?.showModal();
  }
  const url = showcase + '?view=' + feature.key;
  return (
    <section
      id="tour"
      className={s.section}
      aria-labelledby="tour-title"
      style={{ '--accent': feature.color } as CSSProperties}
    >
      <Stars />
      <div className={s.tour}>
        <div className={s.kicker}>
          <Sparkles size={16} />
          功能体验
        </div>
        <div className={s.tabs} role="group" aria-label="选择功能">
          {features.map(({ label, icon: Icon }, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={index === i}
              onClick={() => setIndex(i)}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>
        <div className={s.description} aria-live="polite" key={feature.key}>
          <h2 id="tour-title">
            {feature.lead}
            <br />
            <span>{feature.title}</span>
          </h2>
          <p>{feature.body}</p>
          <button type="button" className={s.try} onClick={openDemo}>
            试用{feature.label}
            <ArrowUpRight size={17} />
          </button>
        </div>
        <button
          ref={preview}
          className={s.preview}
          type="button"
          aria-label={'展开体验' + feature.label}
          onClick={openDemo}
        >
          <Demo key={feature.key} feature={feature} />
        </button>
      </div>
      <dialog
        className={s.dialog}
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label={feature.label + '体验'}
      >
        <div className={s.windowBar}>
          {feature.course} · {feature.label}（示例数据）
          <button type="button" aria-label="关闭体验" onClick={() => dialog.current?.close()}>
            <X size={20} />
          </button>
        </div>
        {open && <iframe title={feature.label + '体验'} src={url} />}
      </dialog>
    </section>
  );
}

export function OrbitHome() {
  const [index, setIndex] = useState(0);
  const course = courses[index];
  const change = (by: number) => setIndex((i) => (i + by + courses.length) % courses.length);
  return (
    <main className={s.page} lang="zh-CN">
      <section className={s.hero} id="sky" aria-label="课程星空">
        <Stars />
        <header className={s.header}>
          <a className={s.brand} href="#sky" aria-label="Syntara 首页">
            <SyntaraMark />
            Syntara
          </a>
          <nav aria-label="页面导航">
            <a href="#sky">课程星空</a>
            <a href="#memory">学习记忆</a>
            <a href="#tour">功能体验</a>
          </nav>
          <div className={s.actions}>
            <Link href="/download">
              <Download size={16} />
              下载桌面版
            </Link>
            <Link href="/test">
              登录
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </header>
        <div className={s.intro}>
          <div className={s.eyebrow}>
            <Sparkles size={17} fill="currentColor" strokeWidth={1.4} />
            AI 课程学习助手
          </div>
          <h1>
            学过的，
            <br />
            <span>真的记得住。</span>
          </h1>
          <p>
            上传课件，AI 帮你记笔记、讲难点、出练习。
            <br />
            每一道错题，都会点亮你的学习星图。
          </p>
          <div className={s.buttons}>
            <Link className={s.primary} href="/test">
              开始学习
              <ArrowRight size={19} />
            </Link>
            <a className={s.secondary} href="#memory">
              <CirclePlay size={19} />
              试做一题
            </a>
          </div>
        </div>
        <div className={s.space} style={{ '--hue': ((index * 53) % 360) + 'deg' } as CSSProperties}>
          <Planet advance={() => change(1)} />
        </div>
        <div className={s.base}>
          <a href="#memory" className={s.scroll}>
            <ArrowDown size={17} />
            向下探索
          </a>
          <div className={s.selector} aria-label="切换示例课程">
            <span className={s.count}>
              {String(index + 1).padStart(2, '0')} <span>/ {courses.length}</span>
            </span>
            <a href="#memory" key={course.code} aria-live="polite">
              {course.code} · {course.name}
            </a>
            <button type="button" aria-label="上一门课" onClick={() => change(-1)}>
              <ChevronLeft size={18} />
            </button>
            <button type="button" aria-label="下一门课" onClick={() => change(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </section>
      <section className={s.section} id="memory" aria-labelledby="memory-title">
        <Stars />
        <Quiz index={index} select={setIndex} />
      </section>
      <Tour />
      <section className={s.closing}>
        <Stars />
        <Dawn />
        <h2>从你的第一份课件开始。</h2>
        <Link className={s.primary} href="/test">
          登录 Syntara
          <ArrowRight size={18} />
        </Link>
        <p>测试版使用 Google 账号登录。老师可在「教学」里认领课程。</p>
      </section>
      <footer className={s.footer}>
        <span>
          <SyntaraMark />© 2026 Syntara
        </span>
        <Link href="/download">下载桌面版</Link>
        <a href="#sky">
          回到顶部
          <ArrowUp size={15} />
        </a>
      </footer>
    </main>
  );
}
