/** Zwei Sprechblasen in der Farbe der Creator-Seite. */
export function ChatWelcome() {
  return (
    <svg className="chat-welcome" aria-hidden="true" viewBox="0 0 188 128" fill="none">
      <g transform="rotate(-10 75 70)">
        <path
          fill="var(--chat-ink)"
          d="M50 31h45a18 18 0 0 1 18 18v24a18 18 0 0 1-18 18H64l-15 11a2 2 0 0 1-3-2V90a18 18 0 0 1-14-17V49a18 18 0 0 1 18-18Z"
        />
        <path
          stroke="var(--chat-paper)"
          opacity=".93"
          strokeWidth="4"
          strokeLinecap="round"
          d="M48 52h36M48 64h19"
        />
      </g>
      <g transform="rotate(8 115 77)">
        <path
          fill="var(--chat-accent)"
          stroke="var(--chat-paper)"
          strokeWidth="5"
          d="M94 43h45a19 19 0 0 1 19 19v24a19 19 0 0 1-14 18v12a3 3 0 0 1-5 2l-17-13H94a19 19 0 0 1-19-19V62a19 19 0 0 1 19-19Z"
        />
        <g fill="var(--chat-on)">
          <circle cx="102" cy="74" r="4" />
          <circle cx="117" cy="74" r="4" />
          <circle cx="132" cy="74" r="4" />
        </g>
      </g>
      <path
        fill="var(--chat-accent)"
        d="M128 6q1 13 13 14-12 1-13 14-1-13-13-14 12-1 13-14ZM23 77q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10Z"
      />
      <path
        stroke="var(--chat-ink)"
        strokeWidth="3"
        strokeLinecap="round"
        d="m31 27-6-7m15 1-2-10M25 37l-9-2m150 46 7 3m-11 6 5 6"
      />
    </svg>
  );
}
