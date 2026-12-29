import { useId, type ReactNode } from 'react';
import './learning-empty-state.css';

type EmptyAction = { label: string; icon?: ReactNode; onClick: () => void };

export function EmptyBook() {
  const paper = useId();
  return (
    <svg className="empty-book" viewBox="0 0 132 86" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={paper} x1="0" y1="0" x2="0.8" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#d6ebff" />
        </linearGradient>
      </defs>
      <ellipse cx="66" cy="77" rx="44" ry="4" fill="#739cff" opacity=".14" />
      <path d="M21 28Q44 23 66 33Q88 23 111 28L114 71Q89 67 66 76Q43 67 18 71Z" fill="#507de3" />
      <path d="M24 25Q48 22 66 31Q84 22 108 25L111 67Q87 62 66 73Q45 62 21 67Z" fill="#a7caff" />
      <g stroke="#a5c8fa" strokeLinejoin="round" fill={`url(#${paper})`}>
        <path d="M66 29Q48 18 28 20L24 63Q46 60 66 71Z" />
        <path d="M66 29Q84 18 104 20L108 63Q86 60 66 71Z" />
      </g>
      <path d="M86 61V75L90 71L94 74V60Z" fill="#ffb956" />
      <g stroke="#93bbf2" strokeWidth="2.4" strokeLinecap="round" fill="none">
        <path d="M36 33Q46 33 56 37M35 42Q45 42 56 46M34 51Q41 51 47 53" />
        <path d="M76 37Q86 33 96 33M76 46Q86 42 97 42M76 55Q82 52 88 52" />
      </g>
      <g className="empty-book-page">
        <path d="M66 29Q84 18 104 20L108 63Q86 60 66 71Z" fill="#eef6ff" stroke="#a5c8fa" />
        <path
          d="M76 37Q86 33 96 33M76 46Q86 42 97 42"
          fill="none"
          stroke="#bcd9ff"
          strokeWidth="2"
        />
      </g>
      <path d="M13 11Q14 18 20 19Q14 20 13 27Q12 20 6 19Q12 18 13 11" fill="#8d9bfa" />
      <path d="M114 6Q115 12 120 13Q115 14 114 20Q113 14 108 13Q113 12 114 6" fill="#ffbf62" />
      <path
        d="M123 39v8m-4-4h8M44 9v6m-3-3h6"
        stroke="#75c8f6"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LearningEmptyState({
  title,
  hint,
  compact = false,
  action,
}: {
  title: string;
  hint?: string;
  compact?: boolean;
  action?: EmptyAction;
}) {
  return (
    <div className={`learning-empty-state${compact ? ' is-compact' : ''}`}>
      <EmptyBook />
      <strong>{title}</strong>
      {hint ? <small>{hint}</small> : null}
      {action ? (
        <button type="button" className="learning-empty-action" onClick={action.onClick}>
          {action.icon}
          <span>{action.label}</span>
        </button>
      ) : null}
    </div>
  );
}
