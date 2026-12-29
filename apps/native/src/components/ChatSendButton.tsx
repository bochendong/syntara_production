import './chat-send-button.css';

export function ChatSendButton({
  disabled,
  label,
  title,
  onStop,
}: {
  disabled: boolean;
  label: string;
  title?: string;
  onStop?: () => void;
}) {
  return (
    <button
      type={onStop ? 'button' : 'submit'}
      className="composer-send-button"
      data-stop={onStop ? '' : undefined}
      disabled={!onStop && disabled}
      aria-label={onStop ? '停止生成' : label}
      title={onStop ? '停止生成' : title}
      onClick={onStop}
    >
      {onStop ? (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <rect
            x="2"
            y="2"
            width="12"
            height="12"
            rx="2.3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
          />
        </svg>
      ) : (
        <svg
          className="composer-send-plane"
          width="26"
          height="26"
          viewBox="0 0 26 26"
          fill="currentColor"
          aria-hidden="true"
        >
          <g className="composer-send-trails" strokeWidth="1.5" strokeLinecap="round">
            <path d="M2.8 16.5 7 15" />
            <path d="M5 21 8 19.9" />
          </g>
          <g className="composer-send-wings">
            <path d="M2.5 10 23 4 10.4 13.2Z" opacity=".84" />
            <path d="M10.4 13.2 23 4 9.8 19.6Z" opacity=".34" />
            <path d="M9.8 19.6 12.2 13.9 16 16.2Z" opacity=".72" />
            <path d="M12.2 13.9 23 4 18.5 19.1Z" />
          </g>
        </svg>
      )}
    </button>
  );
}
