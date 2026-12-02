/** Robot de bienvenida (ilustración propia): saluda con la mano, parpadea y su antena brilla. */
export function Robot({ size = 92 }: { size?: number }) {
  return (
    <svg className="robot" width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <g className="robot-float">
        {/* antena */}
        <line x1="60" y1="14" x2="60" y2="28" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        <circle className="robot-bulb" cx="60" cy="11" r="6" fill="#00aff2" stroke="#fff" strokeWidth="3" />
        {/* cabeza */}
        <rect x="26" y="26" width="68" height="50" rx="18" fill="#fff" />
        <rect x="35" y="36" width="50" height="30" rx="12" fill="#e6f7fe" />
        <g className="robot-eyes">
          <ellipse cx="50" cy="50" rx="5" ry="6" fill="#00aff2" />
          <ellipse cx="70" cy="50" rx="5" ry="6" fill="#00aff2" />
        </g>
        <path d="M52 59 q8 6 16 0" fill="none" stroke="#00aff2" strokeWidth="3" strokeLinecap="round" />
        <circle cx="41" cy="58" r="3" fill="#ffd27a" />
        <circle cx="79" cy="58" r="3" fill="#ffd27a" />
        {/* orejas */}
        <rect x="18" y="42" width="10" height="18" rx="5" fill="#fff" />
        <rect x="92" y="42" width="10" height="18" rx="5" fill="#fff" />
        {/* cuerpo */}
        <rect x="38" y="80" width="44" height="30" rx="12" fill="#fff" />
        <circle cx="60" cy="95" r="6" fill="#ffbb00" stroke="#fff" strokeWidth="2" />
        {/* brazo que saluda */}
        <g className="robot-wave">
          <path d="M82 88 q14 -6 18 -22" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
          <circle cx="100" cy="64" r="7" fill="#fff" />
        </g>
        {/* brazo quieto */}
        <path d="M38 88 q-10 6 -12 16" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      </g>
    </svg>
  );
}
