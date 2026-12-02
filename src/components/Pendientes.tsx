"use client";
import Link from "next/link";
import { useState } from "react";
import { ESTADOS, type Estado } from "@/lib/types";
import { avisosChanged, useAvisos } from "./useAvisos";

/** "Tus compromisos pendientes": lo que quedó a cargo de la persona, para actualizarlo apenas lo haga. */
export function Pendientes() {
  const { data, refresh } = useAvisos();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!data?.activo || data.pendientes.length === 0) return null;

  async function change(meetingId: string, id: string, estado: Estado, label: string) {
    setBusy(`${meetingId}:${id}`); setMsg(null);
    try {
      const r = await fetch(`/api/seguimiento/${meetingId}/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estado }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No pudimos actualizar el estado.");
      setMsg({ ok: true, text: `“${label}” quedó en ${estado}. Avisamos al equipo.` });
      await refresh(); avisosChanged();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const late = (f: string) => { const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(f); return d ? new Date(+d[3], +d[2] - 1, +d[1]) < today : false; };

  return (
    <section className="pend card" aria-label="Tus compromisos pendientes">
      <div className="pend-head">
        <div>
          <h3>Tus compromisos pendientes</h3>
          <p className="muted">Quedaron a tu cargo en las reuniones. Cuando avances, cambia el estado y el equipo recibirá el aviso.</p>
        </div>
        <span className="pend-n">{data.pendientes.length}</span>
      </div>
      <ul>
        {data.pendientes.map((p) => (
          <li key={`${p.meetingId}:${p.id}`} className={late(p.fecha) ? "late" : ""}>
            <div className="pend-txt">
              <b>{p.compromiso}</b>
              <small><Link href={`/acta/${p.meetingId}`}>{p.cliente} · {p.titulo}</Link> · {late(p.fecha) ? <span className="late-tag">Vencido {p.fecha}</span> : `Fecha: ${p.fecha}`}</small>
            </div>
            <select className={`f estado e-${p.estado.replace(/\s/g, "")}`} value={p.estado} disabled={busy === `${p.meetingId}:${p.id}`} onChange={(e) => change(p.meetingId, p.id, e.target.value as Estado, p.compromiso)} aria-label={`Estado de ${p.compromiso}`}>
              {ESTADOS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </li>
        ))}
      </ul>
      {msg && <div className={`notice ${msg.ok ? "ok" : "err"}`}>{msg.text}</div>}
    </section>
  );
}
