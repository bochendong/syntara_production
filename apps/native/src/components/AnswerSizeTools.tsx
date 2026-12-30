import {
  wordAnswerSizeLabels,
  wordAnswerSizes,
  type WordAnswerSize,
} from '../../../../lib/word-answer-size';

const previewHeight = { small: 3, medium: 7, large: 11, auto: 13 } as const;

function SizeIcon({ size }: { size: WordAnswerSize }) {
  return (
    <i>
      <svg
        className="wib-icon"
        viewBox="0 0 26 30"
        width="26"
        height="30"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="2.5"
          y="1.5"
          width="21"
          height="27"
          rx="1.6"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <path d="M6 5.5h14M6 8.5h9" stroke="currentColor" strokeWidth="1.2" />
        <rect
          x="6"
          y="12"
          width="14"
          height={previewHeight[size]}
          fill="#2874d8"
          fillOpacity=".15"
          stroke="#2066bd"
        />
        {size === 'auto' && <path d="M13 14v8m-3-3 3 3 3-3" stroke="#2066bd" strokeWidth="1.5" />}
      </svg>
    </i>
  );
}

// A legacy draft may have no preset. Leave every button unpressed until a
// teacher picks one. Authored Word questions already use Auto in that case.
export function AnswerSizeTools({
  layout,
  label = '作答区大小',
  value,
  busy,
  change,
}: {
  layout: 'ribbon' | 'draft';
  label?: string;
  value?: WordAnswerSize;
  busy?: boolean;
  change: (value: WordAnswerSize) => void;
}) {
  const ribbon = layout === 'ribbon';
  return (
    <div
      className={ribbon ? 'wr-commands wc-sizes' : 'pd-size-options'}
      role="group"
      aria-label={label}
    >
      {wordAnswerSizes.map((size) => {
        const { name, detail } = wordAnswerSizeLabels[size];
        const caption = name + ' · ' + detail;
        const description = size === 'auto' ? '铺满本页剩余空间' : '约 ' + detail;
        return (
          <button
            key={size}
            type="button"
            title={'作答区 · ' + name + '（' + description + '）'}
            aria-label={caption}
            disabled={busy}
            aria-pressed={size === value}
            onClick={() => change(size)}
          >
            {ribbon && <SizeIcon size={size} />}
            {ribbon ? name : caption}
          </button>
        );
      })}
    </div>
  );
}
