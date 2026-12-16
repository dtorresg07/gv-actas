"use client";
import { useMemo, useState } from "react";
import type { TicketSoporte } from "@/lib/soporte";
import { outlookWebUrl } from "@/lib/acta/messages";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fecha = (s: string) => (s ? new Date(s).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "");
const hoy = () => new Date().toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
const F = "font-family:Aptos,'Aptos Display',Calibri,Arial,sans-serif;font-size:12pt";

function resumen(total: number, abiertos: number) {
  if (!total) return "";
  const res = total - abiertos;
  const partes = [abiertos ? `${abiertos} ${abiertos === 1 ? "sigue" : "siguen"} en curso` : "", res ? `${res} ya ${res === 1 ? "quedó resuelto" : "quedaron resueltos"}` : ""].filter(Boolean);
  return `Revisamos ${total} caso${total === 1 ? "" : "s"}: ${partes.join(" y ")}.`;
}

/** Respuesta para el cliente con el estado de sus tickets: se edita, se descarga en PDF o se envía por correo. */
export function RespuestaCliente({ tickets, yo, onClose }: { tickets: TicketSoporte[]; yo: { nombre: string; email: string }; onClose: () => void }) {
  const empresas = useMemo(() => {
    const m = new Map<string, string>();
    tickets.forEach((t) => t.cuenta && m.set(t.cuenta.crmId, t.cuenta.name));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [tickets]);
  const [emp, setEmp] = useState(empresas.length === 1 ? empresas[0][0] : "");
  const deEmp = useMemo(() => tickets.filter((t) => t.cuenta?.crmId === emp).sort((a, b) => Number(b.abierto) - Number(a.abierto) || b.creado.localeCompare(a.creado)), [tickets, emp]);
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const elegido = (t: TicketSoporte) => sel[t.deskId] ?? (t.abierto || Date.now() - Date.parse(t.cerrado || t.creado) < 30 * 864e5);
  const lista = deEmp.filter(elegido);
  const nombre = empresas.find(([id]) => id === emp)?.[1] ?? "";
  const abiertos = lista.filter((t) => t.abierto).length;
  const [intro, setIntro] = useState<string | null>(null);
  const [cierre, setCierre] = useState<string | null>(null);
  const introTxt = intro ?? `Queremos contarles cómo van los casos que tienen con nuestro equipo de Soporte. ${resumen(lista.length, abiertos)} Abajo encuentran el detalle de cada uno.`;
  const cierreTxt = cierre ?? "Seguimos atentos a cada caso y les avisaremos apenas tengamos novedades. Si algo no coincide con lo que están viendo, respondan este correo y lo revisamos juntos.";
  const correos = [...new Set(deEmp.filter((t) => t.origen === "cliente" && t.correo).map((t) => t.correo.toLowerCase()))];
  const [para, setPara] = useState<string | null>(null);
  const paraTxt = para ?? correos.join(", ");
  const [aviso, setAviso] = useState("");
  /** Por ticket: qué pidió el cliente, qué respondió Soporte y el mensaje para el cliente (redactado con IA, editable). */
  type Caso = { solicitud: string; respuesta: string; mensaje: string };
  const [casos, setCasos] = useState<Record<string, Caso>>({});
  const [redactando, setRedactando] = useState(false);
  async function redactar() {
    if (!lista.length) return;
    setRedactando(true); setAviso("");
    try {
      const r = await fetch("/api/soporte/respuesta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cliente: nombre, deskIds: lista.slice(0, 15).map((t) => t.deskId) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "No pudimos leer los tickets.");
      const m: Record<string, Caso> = {};
      (j.casos as ({ id: string } & Caso)[]).forEach((c) => { m[c.id] = { solicitud: c.solicitud, respuesta: c.respuesta, mensaje: c.mensaje }; });
      setCasos(m);
      if (lista.length > 15) setAviso("Redactamos los primeros 15 casos. Para el resto, desmárcalos o vuelve a redactar con los siguientes.");
    } catch (e) { setAviso((e as Error).message); } finally { setRedactando(false); }
  }
  const setCaso = (id: string, k: keyof Caso, v: string) => setCasos((c) => ({ ...c, [id]: { ...(c[id] ?? { solicitud: "", respuesta: "", mensaje: "" }), [k]: v } }));
  const hayCasos = lista.some((t) => casos[t.deskId]);
  const asunto = `Estado de sus casos de soporte · ${nombre} · ${hoy()}`;

  const estado = (t: TicketSoporte) => (t.abierto ? (t.vencido ? "En curso (prioritario)" : "En curso") : "Resuelto");
  const tablaCasos = `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;${F}"><tr>${["Ticket", "Lo que nos pidieron", "Resultado", "Estado"].map((h) => `<th style="border:1px solid #00aff2;background:#00aff2;color:#fff;text-align:left;padding:6px 10px;${F};font-weight:700">${h}</th>`).join("")}</tr>${lista.map((t, i) => { const c = casos[t.deskId]; return `<tr${i % 2 ? ' style="background:#f5fbfe"' : ""}>${[`#${t.id}`, c?.solicitud || t.asunto || "(sin asunto)", c?.mensaje || "—", estado(t)].map((v) => `<td style="border:1px solid #d0d5dd;padding:6px 10px;vertical-align:top;${F};color:#333">${esc(v)}</td>`).join("")}</tr>`; }).join("")}</table>`;
  const tabla = hayCasos ? tablaCasos : `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;${F}"><tr>${["Ticket", "Asunto", "Estado", "Creado", "Resuelto"].map((h) => `<th style="border:1px solid #00aff2;background:#00aff2;color:#fff;text-align:left;padding:6px 10px;${F};font-weight:700">${h}</th>`).join("")}</tr>${lista.map((t, i) => `<tr${i % 2 ? ' style="background:#f5fbfe"' : ""}>${[`#${t.id}`, t.asunto || "(sin asunto)", estado(t), fecha(t.creado), t.abierto ? "—" : fecha(t.cerrado)].map((v) => `<td style="border:1px solid #d0d5dd;padding:6px 10px;vertical-align:top;${F};color:#333">${esc(v)}</td>`).join("")}</tr>`).join("")}</table>`;
  const p = (t: string) => `<p style="${F};color:#333;margin:0 0 10pt">${esc(t).replace(/\n/g, "<br>")}</p>`;
  const cuerpo = `<div style="${F};color:#333;line-height:1.45">${p(`Hola, equipo de ${nombre}:`)}${p(introTxt)}${tabla}<div style="height:12pt"></div>${p(cierreTxt)}${p(`Saludos,\n${yo.nombre}\nCustomer Success · GeoVictoria\n${yo.email}`)}</div>`;
  const texto = `Hola, equipo de ${nombre}:\n\n${introTxt}\n\n${lista.map((t) => { const c = casos[t.deskId]; return c ? `#${t.id} · ${estado(t)}\n   Lo que nos pidieron: ${c.solicitud}\n   Resultado: ${c.mensaje}` : `#${t.id} · ${t.asunto || "(sin asunto)"}\n   ${estado(t)} · Creado ${fecha(t.creado)}${t.abierto ? "" : ` · Resuelto ${fecha(t.cerrado)}`}`; }).join("\n\n")}\n\n${cierreTxt}\n\nSaludos,\n${yo.nombre}\nCustomer Success · GeoVictoria`;

  function pdf() {
    const w = window.open("", "_blank");
    if (!w) { setAviso("Tu navegador bloqueó la ventana. Permite las ventanas emergentes para descargar el PDF."); return; }
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(asunto)}</title><style>@page{margin:18mm}body{margin:0;${F}}</style></head><body>
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #ffbb00;padding-bottom:10px;margin-bottom:18px"><img src="${location.origin}/brand/logo-full-color.svg" alt="GeoVictoria" style="height:34px"><div style="text-align:right;${F};color:#646464">${esc(hoy())}</div></div>
      <h1 style="font-family:Aptos,Calibri,Arial,sans-serif;font-size:16pt;color:#333;margin:0 0 14px">Estado de sus casos de soporte · ${esc(nombre)}</h1>${cuerpo}
      <script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
    w.document.close();
    setAviso("Se abrió la vista para imprimir: elige «Guardar como PDF».");
  }
  async function correo() {
    const to = paraTxt.split(/[,;\s]+/).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([cuerpo], { type: "text/html" }), "text/plain": new Blob([texto], { type: "text/plain" }) })]);
      setAviso("Abrimos Outlook con los destinatarios y el asunto. Haz clic en el cuerpo del correo y pega con Ctrl+V: queda en Aptos 12 con la tabla de casos.");
      window.open(outlookWebUrl({ subject: asunto, text: "", html: "" }, to, []), "_blank", "noopener,noreferrer");
    } catch {
      setAviso("No pudimos copiar con formato; abrimos Outlook con el texto del correo.");
      window.open(outlookWebUrl({ subject: asunto, text: texto, html: "" }, to, []), "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="gate-ov" role="dialog" aria-modal="true" aria-labelledby="rc-t" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rc-card">
        <div className="rc-head"><h2 id="rc-t">Respuesta para el cliente</h2><button className="btn btn-ghost btn-sm" onClick={onClose}>Cerrar</button></div>
        <label className="am-f">Empresa<select className="f" value={emp} onChange={(e) => { setEmp(e.target.value); setSel({}); setPara(null); }}><option value="">Elige la empresa</option>{empresas.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        {!emp ? <p className="muted">Elige la empresa para armar la respuesta con sus tickets del periodo cargado.</p> : (
          <>
            <div className="rc-tks">
              <b>Casos que se incluyen</b> <small className="muted">(por defecto, los abiertos y los resueltos en los últimos 30 días)</small>
              {deEmp.map((t) => (
                <label key={t.deskId} className="rc-tk"><input type="checkbox" checked={elegido(t)} onChange={(e) => setSel((s) => ({ ...s, [t.deskId]: e.target.checked }))} />
                  <span>#{t.id} · {t.asunto || "(sin asunto)"} <small className="muted">· {estado(t)} · {fecha(t.creado)}</small></span></label>
              ))}
            </div>
            <div className="rc-ia">
              <div><b>Resultado de cada ticket</b><small className="muted">Leemos lo que pidió el cliente y lo que respondió Soporte en Zoho Desk, y la IA redacta el resultado para el cliente. Puedes editarlo.</small></div>
              <button className="btn btn-blue btn-sm" onClick={redactar} disabled={redactando || !lista.length}>{redactando ? "Leyendo los tickets…" : hayCasos ? "Volver a redactar" : "✨ Redactar con la respuesta de Soporte"}</button>
            </div>
            {hayCasos && (
              <div className="rc-casos">
                {lista.filter((t) => casos[t.deskId]).map((t) => (
                  <div key={t.deskId} className="rc-caso">
                    <b>#{t.id} · {estado(t)}</b>
                    <label>Lo que pidió el cliente<textarea className="f" rows={2} value={casos[t.deskId].solicitud} onChange={(e) => setCaso(t.deskId, "solicitud", e.target.value)} /></label>
                    <label>Respuesta de Soporte <small className="muted">(interna, no va al cliente)</small><textarea className="f" rows={2} value={casos[t.deskId].respuesta} onChange={(e) => setCaso(t.deskId, "respuesta", e.target.value)} /></label>
                    <label>Resultado para el cliente<textarea className="f" rows={3} value={casos[t.deskId].mensaje} onChange={(e) => setCaso(t.deskId, "mensaje", e.target.value)} /></label>
                  </div>
                ))}
              </div>
            )}
            <label className="am-f">Mensaje inicial<textarea className="f" rows={3} value={introTxt} onChange={(e) => setIntro(e.target.value)} /></label>
            <label className="am-f">Cierre<textarea className="f" rows={2} value={cierreTxt} onChange={(e) => setCierre(e.target.value)} /></label>
            <label className="am-f">Para <small className="muted">(contactos que abrieron los tickets; puedes cambiarlos)</small><input className="f" value={paraTxt} onChange={(e) => setPara(e.target.value)} placeholder="correo@cliente.com" /></label>
            <div className="rc-prev" aria-label="Vista previa" dangerouslySetInnerHTML={{ __html: cuerpo }} />
            <div className="rc-actions">
              <button className="btn btn-secondary" onClick={pdf} disabled={!lista.length}>Descargar PDF</button>
              <button className="btn btn-primary" onClick={correo} disabled={!lista.length}>Enviar por correo (Outlook)</button>
            </div>
            {aviso && <div className="notice ok" role="status">{aviso}</div>}
          </>
        )}
      </div>
    </div>
  );
}
