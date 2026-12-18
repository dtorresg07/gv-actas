import { AVATARES, type AvatarId } from "@/lib/avatares";

/** Robot de bienvenida (ilustración propia): brilla, saluda con la mano, parpadea y lo rodean destellos.
 *  Con `avatar`, toma los rasgos del avatar elegido (colores, lentes, moño, audífonos, gorra…). Sin hooks: sirve en el servidor. */
export function RobotSvg({ size = 92, glow = true, avatar }: { size?: number; glow?: boolean; avatar?: AvatarId | null }) {
  const r = avatar ? AVATARES[avatar] : null;
  const ac = r?.acento ?? "#00aff2";
  const ojos = r?.ojos ?? "#3fd3ff";
  const pant = r?.pantalla ?? ["#0a2540", "#123a5e"];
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
          <stop offset="0%" stopColor={pant[0]} />
          <stop offset="100%" stopColor={pant[1]} />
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
        {!r?.gorra && <><line x1="70" y1="20" x2="70" y2="34" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
        <circle className="robot-bulb" cx="70" cy="15" r="8" fill={ac} stroke="#fff" strokeWidth="3.5" /></>}
        {/* orejas o audífonos */}
        {r?.audifonos
          ? <><path d="M24 60 q0 -40 46 -40 q46 0 46 40" fill="none" stroke="#334155" strokeWidth="6" /><rect x="16" y="46" width="16" height="28" rx="7" fill="#334155" stroke="#fff" strokeWidth="2" /><rect x="108" y="46" width="16" height="28" rx="7" fill="#334155" stroke="#fff" strokeWidth="2" /><path d="M22 72 q6 16 24 18" fill="none" stroke="#334155" strokeWidth="3.5" /><circle cx="47" cy="90" r="4" fill="#334155" /></>
          : <><rect x="20" y="50" width="12" height="22" rx="6" fill={ac} stroke="#fff" strokeWidth="3" />
        <rect x="108" y="50" width="12" height="22" rx="6" fill={ac} stroke="#fff" strokeWidth="3" /></>}
        {r?.aretes && <><circle cx="26" cy="78" r="4" fill={r.aretes} /><circle cx="114" cy="78" r="4" fill={r.aretes} /></>}
        {/* cabeza */}
        <rect x="30" y="32" width="80" height="58" rx="22" fill="url(#rb-body)" stroke="#fff" strokeWidth="2" />
        {r?.flequillo && <path d="M32 56 q4 -26 38 -26 q32 0 38 22 q-18 -10 -36 -4 q-20 -8 -40 8z" fill={r.flequillo} />}
        {r?.gorra && <><path d="M30 48 q2 -24 40 -24 q38 0 40 24z" fill={r.gorra} /><path d="M70 44 h50 q4 0 2 4 l-6 4 h-46z" fill={r.gorra} /><circle cx="70" cy="26" r="3.5" fill="#fff" /></>}
        <rect x="40" y="43" width="60" height="36" rx="15" fill="url(#rb-screen)" />
        <g className="robot-eyes">
          <ellipse cx="57" cy="59" rx="6.5" ry="7.5" fill={ojos} />
          <ellipse cx="83" cy="59" rx="6.5" ry="7.5" fill={ojos} />
          <circle cx="59.5" cy="56" r="2.2" fill="#fff" />
          <circle cx="85.5" cy="56" r="2.2" fill="#fff" />
        </g>
        {r?.pestanas && <g stroke={ojos} strokeWidth="2.2" strokeLinecap="round"><path d="M50 50 l-3 -4M54 48 l-1 -4M90 50 l3 -4M86 48 l1 -4" /></g>}
        {r?.lentes === "redondos" && <g fill="none" stroke="#fff" strokeWidth="3"><circle cx="57" cy="59" r="10.5" /><circle cx="83" cy="59" r="10.5" /><path d="M67.5 58 h5" /></g>}
        {r?.lentes === "cuadrados" && <g fill="none" stroke="#fff" strokeWidth="3"><rect x="45" y="49" width="23" height="19" rx="5" /><rect x="72" y="49" width="23" height="19" rx="5" /><path d="M68 57 h4" /></g>}
        {r?.bigote
          ? <path d="M58 72 q6 -6 12 0 q6 -6 12 0 q-6 6 -12 2 q-6 4 -12 -2z" fill={ac} />
          : <path d="M60 70 q10 7 20 0" fill="none" stroke={ac === "#ffbb00" ? "#ffd75e" : "#ffbb00"} strokeWidth="3.5" strokeLinecap="round" />}
        <circle cx="47" cy="69" r="3.5" fill="#ff8fb1" opacity=".85" />
        <circle cx="93" cy="69" r="3.5" fill="#ff8fb1" opacity=".85" />
        {r?.mono && <g transform="translate(98 30) rotate(18)"><path d="M0 0 l-14 -9 v18z M0 0 l14 -9 v18z" fill={r.mono} /><circle r="4.5" fill="#fff" /><circle r="2.5" fill={r.mono} /></g>}
        {r?.diadema && <><path d="M34 46 q4 -22 36 -22 q32 0 36 22" fill="none" stroke={r.diadema} strokeWidth="5" strokeLinecap="round" /><path className="robot-star" d="M70 6 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1z" fill={r.diadema} stroke="#fff" strokeWidth="1.5" /></>}
        {r?.flores && <g><circle cx="36" cy="36" r="5" fill="#ff7eb3" /><circle cx="44" cy="32" r="5" fill="#ffbb00" /><circle cx="40" cy="40" r="5" fill="#ff7eb3" /><circle cx="40" cy="36" r="3" fill="#fff" /></g>}
        {/* cuerpo */}
        <rect x="44" y="94" width="52" height="34" rx="14" fill="url(#rb-body)" stroke="#fff" strokeWidth="2" />
        <circle className="robot-heart" cx="70" cy="111" r="8" fill={r ? ac : "#ffbb00"} stroke="#fff" strokeWidth="2.5" />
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
