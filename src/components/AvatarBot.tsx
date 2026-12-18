"use client";
import { useId } from "react";

import { AVATARES, type AvatarId } from "@/lib/avatares";
export { AVATARES, LISTA_AVATARES, esAvatar, type AvatarId } from "@/lib/avatares";

export function AvatarBot({ id, size = 40, animado = true }: { id: AvatarId; size?: number; animado?: boolean }) {
  const r = AVATARES[id] ?? AVATARES.geo;
  const u = useId().replace(/:/g, "");
  const ojo = (cx: number) => <><ellipse cx={cx} cy="64" rx="7" ry="8" fill={r.ojos} /><circle cx={cx + 2.5} cy="61" r="2.4" fill="#fff" /></>;
  return (
    <svg className={`avbot${animado ? " anim" : ""}`} width={size} height={size} viewBox="16 8 108 108" role="img" aria-label={`Avatar ${r.nombre}`}>
      <defs>
        <linearGradient id={`b${u}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fff" /><stop offset="100%" stopColor="#eef6fb" /></linearGradient>
        <linearGradient id={`p${u}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor={r.pantalla[0]} /><stop offset="100%" stopColor={r.pantalla[1]} /></linearGradient>
      </defs>
      <rect x="0" y="0" width="140" height="140" fill={r.acento} opacity=".18" />
      <g className="avbot-float">
        {/* cuerpo (hombros) */}
        <path d="M30 140 q0 -26 40 -26 q40 0 40 26z" fill={`url(#b${u})`} stroke={r.acento} strokeWidth="3" />
        <circle cx="70" cy="128" r="6" fill={r.acento} />
        {/* antena */}
        {!r.gorra && <><line x1="70" y1="22" x2="70" y2="36" stroke={r.acento} strokeWidth="4.5" strokeLinecap="round" /><circle className="avbot-bulb" cx="70" cy="17" r="7" fill={r.acento} stroke="#fff" strokeWidth="3" /></>}
        {/* orejas / audífonos */}
        {r.audifonos
          ? <><path d="M26 64 q0 -40 44 -40 q44 0 44 40" fill="none" stroke="#334155" strokeWidth="6" /><rect x="18" y="52" width="16" height="28" rx="7" fill="#334155" /><rect x="106" y="52" width="16" height="28" rx="7" fill="#334155" /><path d="M24 78 q6 18 26 20" fill="none" stroke="#334155" strokeWidth="3.5" /><circle cx="52" cy="98" r="4" fill="#334155" /></>
          : <><rect x="22" y="54" width="12" height="22" rx="6" fill={r.acento} stroke="#fff" strokeWidth="3" /><rect x="106" y="54" width="12" height="22" rx="6" fill={r.acento} stroke="#fff" strokeWidth="3" /></>}
        {r.aretes && <><circle cx="28" cy="82" r="4" fill={r.aretes} /><circle cx="112" cy="82" r="4" fill={r.aretes} /></>}
        {/* cabeza */}
        <rect x="32" y="36" width="76" height="62" rx="24" fill={`url(#b${u})`} stroke="#fff" strokeWidth="2" />
        {r.flequillo && <path d="M34 60 q4 -26 36 -26 q30 0 36 22 q-18 -10 -34 -4 q-20 -8 -38 8z" fill={r.flequillo} />}
        {r.gorra && <><path d="M32 52 q2 -24 38 -24 q36 0 38 24z" fill={r.gorra} /><path d="M70 48 h48 q4 0 2 4 l-6 4 h-44z" fill={r.gorra} /><circle cx="70" cy="30" r="3.5" fill="#fff" /></>}
        <rect x="41" y="47" width="58" height="38" rx="15" fill={`url(#p${u})`} />
        <g className="avbot-eyes">{ojo(57)}{ojo(83)}</g>
        {r.pestanas && <g stroke={r.ojos} strokeWidth="2.2" strokeLinecap="round"><path d="M50 55 l-3 -4M54 53 l-1 -4M90 55 l3 -4M86 53 l1 -4" /></g>}
        {r.lentes === "redondos" && <g fill="none" stroke="#fff" strokeWidth="3"><circle cx="57" cy="64" r="11" /><circle cx="83" cy="64" r="11" /><path d="M68 63 h4" /></g>}
        {r.lentes === "cuadrados" && <g fill="none" stroke="#fff" strokeWidth="3"><rect x="45" y="54" width="23" height="19" rx="5" /><rect x="72" y="54" width="23" height="19" rx="5" /><path d="M68 62 h4" /></g>}
        {r.bigote
          ? <path d="M58 78 q6 -6 12 0 q6 -6 12 0 q-6 6 -12 2 q-6 4 -12 -2z" fill={r.acento} />
          : <path d="M61 76 q9 6 18 0" fill="none" stroke={r.acento === "#ffbb00" ? "#ffd75e" : "#ffbb00"} strokeWidth="3.5" strokeLinecap="round" />}
        <circle cx="47" cy="80" r="3.5" fill="#ff8fb1" opacity=".85" /><circle cx="93" cy="80" r="3.5" fill="#ff8fb1" opacity=".85" />
        {r.mono && <g transform="translate(96 32) rotate(18)"><path d="M0 0 l-14 -9 v18z M0 0 l14 -9 v18z" fill={r.mono} /><circle r="4.5" fill="#fff" /><circle r="2.5" fill={r.mono} /></g>}
        {r.diadema && <><path d="M36 50 q4 -22 34 -22 q30 0 34 22" fill="none" stroke={r.diadema} strokeWidth="5" strokeLinecap="round" /><path className="avbot-star" d="M70 14 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1z" fill={r.diadema} stroke="#fff" strokeWidth="1.5" /></>}
        {r.flores && <g><circle cx="38" cy="40" r="5" fill="#ff7eb3" /><circle cx="46" cy="36" r="5" fill="#ffbb00" /><circle cx="42" cy="44" r="5" fill="#ff7eb3" /><circle cx="42" cy="40" r="3" fill="#fff" /></g>}
      </g>
    </svg>
  );
}
