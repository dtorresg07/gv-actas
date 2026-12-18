"use client";
import { useEffect, useMemo, useState } from "react";
import type { TranscriptLine } from "@/lib/types";

/** Transcripción real de la reunión, tal como la registró Samu, y enlace a la grabación. */
export function TranscripcionPanel({ meetingId, link, presencial }: { meetingId: string; link?: string; presencial?: boolean }) {
  const [lineas, setLineas] = useState<TranscriptLine[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (presencial) return;
    let vivo = true;
    fetch(`/api/actas/${meetingId}/transcripcion`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!vivo) return; if (!r.ok) setErr(j.error ?? "No pudimos traer la transcripción."); else setLineas(j.lineas ?? []); })
      .catch(() => vivo && setErr("No pudimos conectarnos. Intenta de nuevo."));
    return () => { vivo = false; };
  }, [meetingId, presencial]);

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (lineas ?? []).filter((l) => !t || `${l.speaker} ${l.text}`.toLowerCase().includes(t));
  }, [lineas, q]);
  const texto = (lineas ?? []).map((l) => `[${l.t}] ${l.speaker}: ${l.text}`).join("\n");

  async function copiar() {
    try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1800); } catch { /* sin permiso */ }
  }
  function descargar() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([texto], { type: "text/plain;charset=utf-8" }));
    a.download = `Transcripción ${meetingId}.txt`; a.click();
  }

  return (
    <section className="msg card tr-panel" aria-label="Transcripción real">
      <div className="msg-head">
        <div><h3>Transcripción real</h3><p className="muted">Lo que se dijo en la reunión, palabra por palabra, tal como lo registró Samu. Sirve para revisar el acta; no se edita.</p></div>
        <div className="tr-actions">
          {link && <a className="btn btn-blue" href={link} target="_blank" rel="noopener noreferrer">Ver la grabación ↗</a>}
          {!!lineas?.length && <><button className="btn btn-secondary" onClick={copiar}>{copiado ? "¡Copiada!" : "Copiar"}</button><button className="btn btn-ghost" onClick={descargar}>Descargar .txt</button></>}
        </div>
      </div>
      {presencial ? <div className="notice">Esta acta es de una reunión presencial: no tiene grabación ni transcripción.</div>
        : err ? <div className="notice err">{err}</div>
        : !lineas ? <div className="muted">Trayendo la transcripción desde Samu…</div>
        : !lineas.length ? <div className="notice">Samu no tiene transcripción de esta reunión.</div>
        : <>
          <input className="input tr-q" type="search" placeholder="Buscar en la transcripción (persona o palabra)…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar en la transcripción" />
          <div className="muted tr-n">{visibles.length} de {lineas.length} intervenciones</div>
          <ol className="tr-list">
            {visibles.map((l, i) => (
              <li key={i}><span className="tr-t">{l.t}</span><div><b>{l.speaker}</b><p>{l.text}</p></div></li>
            ))}
          </ol>
        </>}
    </section>
  );
}
