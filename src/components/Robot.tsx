/** Robot de bienvenida (ilustración propia): brilla, saluda con la mano, parpadea y lo rodean destellos. */
export function Robot({ size = 92, glow = true }: { size?: number; glow?: boolean }) {
  return (
    <svg className="robot" width={size} height={size} viewBox="0 0 140 140" aria-hidden="true">
      <defs>
        <radialGradient id="rb-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff" stopOpacity=".95" />
          <stop offset="55%" stopColor="#fff" stopOpacity=".35" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rb-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#eef9ff" />
        </linearGradient>
        <linearGradient id="rb-screen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0a2540" />
          <stop offset="100%" stopColor="#123a5e" />
        </linearGradient>
      </defs>
      {glow && <circle className="robot-halo" cx="70" cy="72" r="66" fill="url(#rb-halo)" />}
      {glow && (
        <g className="robot-sparks" fill="#fff">
          <path className="sp a" d="M18 30l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" />
          <path className="sp b" d="M120 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
          <path className="sp c" d="M124 104l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" />
          <circle className="sp d" cx="14" cy="98" r="3" />
        </g>
      )}
      <g className="robot-float">
        {/* antena */}
        <line x1="70" y1="20" x2="70" y2="34" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
        <circle className="robot-bulb" cx="70" cy="15" r="8" fill="#00aff2" stroke="#fff" strokeWidth="3.5" />
        {/* orejas */}
        <rect x="20" y="50" width="12" height="22" rx="6" fill="#00aff2" stroke="#fff" strokeWidth="3" />
        <rect x="108" y="50" width="12" height="22" rx="6" fill="#00aff2" stroke="#fff" strokeWidth="3" />
        {/* cabeza */}
        <rect x="30" y="32" width="80" height="58" rx="22" fill="url(#rb-body)" stroke="#fff" strokeWidth="2" />
        <rect x="40" y="43" width="60" height="36" rx="15" fill="url(#rb-screen)" />
        <g className="robot-eyes">
          <ellipse cx="57" cy="59" rx="6.5" ry="7.5" fill="#3fd3ff" />
          <ellipse cx="83" cy="59" rx="6.5" ry="7.5" fill="#3fd3ff" />
          <circle cx="59.5" cy="56" r="2.2" fill="#fff" />
          <circle cx="85.5" cy="56" r="2.2" fill="#fff" />
        </g>
        <path d="M60 70 q10 7 20 0" fill="none" stroke="#ffbb00" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="47" cy="69" r="3.5" fill="#ff8fb1" opacity=".85" />
        <circle cx="93" cy="69" r="3.5" fill="#ff8fb1" opacity=".85" />
        {/* cuerpo */}
        <rect x="44" y="94" width="52" height="34" rx="14" fill="url(#rb-body)" stroke="#fff" strokeWidth="2" />
        <circle className="robot-heart" cx="70" cy="111" r="8" fill="#ffbb00" stroke="#fff" strokeWidth="2.5" />
        {/* brazo que saluda */}
        <g className="robot-wave">
          <path d="M96 103 q17 -7 21 -26" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
          <circle cx="117" cy="74" r="8.5" fill="#fff" />
        </g>
        {/* brazo quieto */}
        <path d="M44 103 q-12 7 -14 19" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
      </g>
    </svg>
  );
}
