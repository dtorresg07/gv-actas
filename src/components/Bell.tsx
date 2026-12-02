"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAvisos } from "./useAvisos";

function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "ahora"; if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
}

/** Campana con los avisos de cambios de estado y compromisos asignados. */
export function Bell() {
  const { data, refresh } = useAvisos();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  if (!data?.activo) return null;
  const unread = data.noLeidos;

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread) { await fetch("/api/avisos", { method: "POST" }).catch(() => undefined); refresh(); }
  }

  return (
    <div className="bell" ref={box}>
      <button className="bell-btn" onClick={toggle} aria-label={`Avisos${unread ? `: ${unread} nuevos` : ""}`} aria-expanded={open}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {unread > 0 && <span className="bell-n">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label="Avisos">
          <div className="bell-head"><b>Avisos</b>{data.pendientes.length > 0 && <span className="muted">{data.pendientes.length} pendiente(s) a tu cargo</span>}</div>
          {data.avisos.length === 0 ? <p className="muted bell-empty">Aún no hay avisos. Aquí verás los cambios de estado de los compromisos de tus reuniones.</p> : (
            <ul>
              {data.avisos.map((a) => (
                <li key={a.id}>
                  <Link href={`/acta/${a.meetingId}`} onClick={() => setOpen(false)}>
                    {a.tipo === "asignado"
                      ? <span><b>{a.por}</b> te asignó: “{a.compromiso}”</span>
                      : <span><b>{a.por}</b> cambió “{a.compromiso}” a <b className={`txt-e-${(a.a ?? "").replace(/\s/g, "")}`}>{a.a}</b></span>}
                    <small>{a.cliente} · {ago(a.at)}</small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
