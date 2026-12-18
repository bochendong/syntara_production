import { useState } from 'react';
import { CourseModal } from './CourseModal';

export type HandoutChoice = {
  mode: 'faithful' | 'rebuild';
  slides: boolean;
  pictures: boolean;
  language: 'source' | 'zh';
};

export function HandoutChoiceDialog({
  name,
  pdf,
  pptx,
  onClose,
  onGenerate,
}: {
  name: string;
  pdf: boolean;
  pptx: boolean;
  onClose: () => void;
  onGenerate: (choice: HandoutChoice) => void;
}) {
  const [choice, setChoice] = useState<HandoutChoice>({
    mode: 'faithful',
    slides: pptx,
    pictures: true,
    language: 'zh',
  });
  const rebuild = choice.mode === 'rebuild';
  return (
    <CourseModal title="生成讲义" subtitle={name} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onGenerate(choice);
        }}
      >
        <div className="cp-form-fields">
          <fieldset className="cp-admission-options">
            <legend>希望 AI 怎样使用原稿？</legend>
            {(['faithful', 'rebuild'] as const).map((mode) => (
              <label key={mode}>
                <input
                  type="radio"
                  name="handout-mode"
                  checked={choice.mode === mode}
                  onChange={() => setChoice({ ...choice, mode })}
                />
                <span>
                  <strong>{mode === 'faithful' ? '忠实整理' : 'AI 重构'}</strong>
                  <small>
                    {mode === 'faithful'
                      ? '适合已经写好的讲义。沿用原文、顺序和例题，整理版式与题块。'
                      : '适合课堂幻灯片或提纲。围绕核心知识重新安排讲法，补充情境、推导和新题。原图和原题可能不保留。'}
                  </small>
                </span>
              </label>
            ))}
          </fieldset>
          {rebuild && (
            <label className="cp-field">
              成稿语言
              <select
                value={choice.language}
                onChange={(e) =>
                  setChoice({ ...choice, language: e.target.value === 'zh' ? 'zh' : 'source' })
                }
              >
                <option value="zh">简体中文</option>
                <option value="source">沿用原稿语言</option>
              </select>
            </label>
          )}
          {rebuild && (
            <label className="cp-muted">
              <input
                type="checkbox"
                checked={choice.pictures}
                onChange={(e) => setChoice({ ...choice, pictures: e.target.checked })}
              />{' '}
              生成可打印的 Word 静态插图
            </label>
          )}
          {pptx && (
            <p className="cp-muted">
              系统会自动将可见幻灯片转成 PDF，供 AI
              读取图表、公式与正文。隐藏页和讲者备注不参与整理。
            </p>
          )}
          {pdf && (
            <label className="cp-muted">
              <input
                type="checkbox"
                checked={choice.slides}
                onChange={(e) => setChoice({ ...choice, slides: e.target.checked })}
              />{' '}
              按幻灯片读取，发送页面图像以识别图示、手写和分步内容
            </label>
          )}
          <p className="cp-muted">
            平台 AI 将读取{choice.slides ? '页面图像和正文' : '可识别的正文'}
            并消耗模型用量。生成的 Word 讲义另存到待发布区，原稿保留。
          </p>
        </div>
        <footer className="cp-form-actions">
          <button type="button" onClick={onClose}>
            仅保留原稿
          </button>
          <button type="submit" className="cp-primary">
            生成待发布稿
          </button>
        </footer>
      </form>
    </CourseModal>
  );
}
