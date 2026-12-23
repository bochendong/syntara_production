import { useId } from 'react';
import './chat-flight.css';

/** A folded paper plane and a looping trail for an empty desktop conversation. */
export function ChatFlight() {
  const id = useId();
  const paint = (part: string) => 'url(#' + id + part + ')';
  return (
    <svg className="chat-flight" viewBox="0 0 360 126" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id + 'wing'} x1="0" y1="0" x2=".88" y2=".48">
          <stop stopColor="#9eefff" />
          <stop offset=".5" stopColor="#53bdff" />
          <stop offset="1" stopColor="#5081fc" />
        </linearGradient>
        <linearGradient id={id + 'paper'} x1=".1" y1=".9" x2=".83" y2=".22">
          <stop stopColor="#cedaff" />
          <stop offset=".53" stopColor="#91d5ff" />
          <stop offset="1" stopColor="#dbf9ff" />
        </linearGradient>
        <linearGradient id={id + 'fold'} x1="0" y1=".75" x2=".84" y2="0">
          <stop stopColor="#3648b8" />
          <stop offset="1" stopColor="#528bff" />
        </linearGradient>
        <linearGradient id={id + 'trail'}>
          <stop stopColor="#afa4ff" stopOpacity=".05" />
          <stop offset=".52" stopColor="#a59aff" />
          <stop offset="1" stopColor="#57b7ff" />
        </linearGradient>
        <radialGradient id={id + 'shadow'}>
          <stop stopColor="#799aff" stopOpacity=".22" />
          <stop offset="1" stopColor="#baceff" stopOpacity="0" />
        </radialGradient>
        <path id={id + 'star'} d="M0 -8Q1 -1 7 0Q1 1 0 8Q-1 1 -7 0Q-1 -1 0 -8" />
      </defs>
      <ellipse cx="208" cy="111" rx="67" ry="8" fill={paint('shadow')} />
      <g className="flight-wake">
        <path
          className="flight-route"
          d="M6 69C51 79 105 46 89 32C68 14 49 89 119 90Q148 92 182 73"
          fill="none"
          stroke={paint('trail')}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeDasharray="4 7"
        />
        <g fill="#7f9cf7">
          <circle cx="35" cy="47" r="2" opacity=".48" />
          <circle cx="148" cy="103" r="1.7" />
          <circle cx="118" cy="54" r="1.5" />
        </g>
        <g fill="#64c7ee">
          <circle cx="69" cy="93" r="2.2" />
          <circle cx="104" cy="19" r="1.6" />
          <circle cx="307" cy="75" r="1.8" />
        </g>
        <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.1">
          <path transform="translate(114 31) rotate(12)" d="M-6 0H6M0 -6V6" stroke="#72c7ff" />
          <path
            transform="translate(121 71) rotate(-10)"
            d="M-9 -3H-6L-3 3L2 -9H10"
            stroke="#817ff3"
          />
          <path
            transform="translate(287 57) rotate(10)"
            d="M-7 -4H7M-3 -4L-5 5M3 -4Q0 6 5 5"
            stroke="#87a7fe"
          />
        </g>
      </g>
      <g className="flight-sparks">
        <use href={'#' + id + 'star'} x="50" y="80" fill="#b6a6ff" />
        <use href={'#' + id + 'star'} x="153" y="24" fill="#ffbe54" />
        <use href={'#' + id + 'star'} x="316" y="34" fill="#76d5f7" />
        <use href={'#' + id + 'star'} x="268" y="85" fill="#ffbe54" />
      </g>
      <g className="flight-plane">
        <path d="M139 46L271 14L190 65Z" fill={paint('paper')} />
        <path d="M190 65L271 14L182 98Z" fill={paint('fold')} />
        <path d="M182 98L201 69L222 78Z" fill="#92b5ff" />
        <path d="M199 70L271 14L234 96Q233 98 231 96Z" fill={paint('wing')} />
        <path d="M199 70L271 14L203 72Z" fill="#fff" opacity=".64" />
        <path d="M139 46L271 14L146 48Z" fill="#bcefff" />
        <path
          d="M162 50L199 39M168 53L187 47"
          stroke="#fff"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity=".83"
        />
        <path
          d="M218 75L225 80M225 73L231 77"
          stroke="#d3f8ff"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
