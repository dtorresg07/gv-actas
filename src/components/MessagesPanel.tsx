"use client";
import { useMemo, useState } from "react";
import type { Acta, MeetingSummary } from "@/lib/types";
import { emailMessage, mailtoUrl, outlookWebUrl, teamsMessage, teamsUrl, whatsappMessage, whatsappUrl, type Message } from "@/lib/acta/messages";

type Kind = "correo" | "whatsapp" | "teams";
const isGV = (e: string) => /@(geovictoria\.(com|pro)|geo-victoria\.com)$/i.test(e);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Copia texto y, si se puede, también HTML (para que Outlook o Teams conserven el formato al pegar). */
async function copy(text: string, html?: string): Promise<boolean> {
  try {
    if (html && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
    } else {
      await navigator.clipboard.writeText(text);
    }
    return true;
  } catch {
    return false;
  }
}

/** Correo, WhatsApp y Teams armados con lo que está en el acta en este momento. */
export function MessagesPanel({ acta, meeting, user, kind }: { acta: Acta; meeting: MeetingSummary; user: { name: string; email: string }; kind: Kind }) {
  const auto: Message = useMemo(
    () => (kind === "correo" ? emailMessage(acta, user) : kind === "whatsapp" ? whatsappMessage(acta, user) : teamsMessage(acta, user)),
    [acta, user, kind],
  );
  // Si la persona edita el texto, se respeta su versión hasta que pida restablecerlo.
  const [edited, setEdited] = useState<Record<Kind, string | null>>({ correo: null, whatsapp: null, teams: null });
  const [subject, setSubject] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const text = edited[kind] ?? auto.text;
  const subj = subject ?? auto.subject ?? "";
  const html = edited[kind] === null ? auto.html : `<div>${esc(text).replace(/\n/g, "<br>")}</div>`;
  const msg: Message = { subject: subj, text, html };

  // Todos los invitados (clientes y colaboradores) van en "Para"; quien envía no se incluye.
  const invitados = useMemo(() => [...new Set([...meeting.emails, ...meeting.people.map((p) => p.email ?? "")].map((e) => e.trim().toLowerCase()).filter((e) => /@/.test(e) && e !== user.email.toLowerCase()))]
    .sort((a, b) => Number(isGV(a)) - Number(isGV(b))), [meeting.emails, meeting.people, user.email]);
  const [paraTxt, setParaTxt] = useState<string | null>(null);
  const para = (paraTxt ?? invitados.join(", ")).split(/[,;\s]+/).map((e) => e.trim()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  const clientEmails = para;
  const gvEmails: string[] = [];
  const [pegar, setPegar] = useState(false);
  /** Outlook no recibe formato por enlace: se copia el correo con formato (Aptos 12 y tabla) y se abre Outlook para pegarlo. */
  async function abrirOutlook(url: string) {
    const ok = await copy(text, html);
    window.open(url, "_blank", "noopener,noreferrer");
    setPegar(ok);
    setTimeout(() => setPegar(false), 12000);
  }

  async function doCopy(label: string, withHtml = true) {
    const ok = await copy(kind === "correo" && label === "asunto" ? subj : text, withHtml && label !== "asunto" ? html : undefined);
    setCopied(ok ? label : "error");
    setTimeout(() => setCopied(null), 2200);
  }

  const info = {
    correo: { title: "Correo para el cliente", hint: "Resumen del acta listo para Outlook. Se actualiza solo con lo que cambies en el acta." },
    whatsapp: { title: "Recordatorio para WhatsApp", hint: "Mensaje corto con lo pendiente: compromiso, responsable y fecha. Solo incluye lo que no está Realizado ni Cancelado." },
    teams: { title: "Aviso interno para Teams", hint: "Para el equipo GeoVictoria: compromisos, fechas, estados y avances." },
  }[kind];

  return (
    <section className="msg card" aria-label={info.title}>
      <div className="msg-head">
        <div>
          <h3>{info.title}</h3>
          <p className="muted">{info.hint}</p>
        </div>
        {edited[kind] !== null && <button className="link-btn small" onClick={() => setEdited((e) => ({ ...e, [kind]: null }))}>Restablecer texto automático</button>}
      </div>

      {kind === "correo" && (
        <>
          <div className="msg-to">
            <label style={{ display: "grid", gap: 4, width: "100%" }}><span><b>Para</b> <small className="muted">(todos los invitados de la reunión: clientes y colaboradores; puedes agregar o quitar correos)</small></span>
              <textarea className="search" rows={2} value={paraTxt ?? invitados.join(", ")} onChange={(e) => setParaTxt(e.target.value)} aria-label="Destinatarios" placeholder="correo@empresa.com, otro@empresa.com" /></label>
          </div>
          <label className="msg-subj">
            <b>Asunto</b>
            <input className="search" value={subj} onChange={(e) => setSubject(e.target.value)} />
          </label>
        </>
      )}

      <textarea
        className={`msg-text ${kind}`} value={text} spellCheck
        rows={Math.min(28, Math.max(8, text.split("\n").length + 1))}
        onChange={(e) => setEdited((x) => ({ ...x, [kind]: e.target.value }))}
        aria-label="Texto del mensaje"
      />

      <div className="msg-actions">
        {kind === "correo" && (
          <>
            <button className="btn btn-primary" onClick={() => doCopy("correo")}>{copied === "correo" ? "¡Copiado!" : "Copiar con formato"}</button>
            <button className="btn btn-blue" onClick={() => abrirOutlook(outlookWebUrl({ ...msg, text: "" }, clientEmails, gvEmails))}>Abrir en Outlook</button>
            <a className="btn btn-secondary" href={mailtoUrl(msg, clientEmails, gvEmails)}>Abrir en mi app de correo</a>
            <button className="btn btn-ghost btn-sm" onClick={() => doCopy("asunto", false)}>{copied === "asunto" ? "¡Asunto copiado!" : "Copiar asunto"}</button>
            {pegar && <div className="notice ok" role="status" style={{ width: "100%" }}>Abrimos Outlook con los destinatarios y el asunto. <b>Haz clic en el cuerpo del correo y pega con Ctrl+V</b>: el texto queda en Aptos 12 y los compromisos en tabla.</div>}
          </>
        )}
        {kind === "whatsapp" && (
          <>
            <button className="btn btn-primary" onClick={() => doCopy("wa", false)}>{copied === "wa" ? "¡Copiado!" : "Copiar mensaje"}</button>
            <a className="btn btn-blue" href={whatsappUrl(msg)} target="_blank" rel="noopener noreferrer">Abrir en WhatsApp</a>
          </>
        )}
        {kind === "teams" && (
          <>
            <button className="btn btn-primary" onClick={() => doCopy("teams")}>{copied === "teams" ? "¡Copiado!" : "Copiar con formato"}</button>
            <a className="btn btn-blue" href={teamsUrl(msg, gvEmails)} target="_blank" rel="noopener noreferrer">{gvEmails.length ? "Abrir chat con el equipo" : "Abrir en Teams"}</a>
          </>
        )}
      </div>
      {copied === "error" && <div className="notice err">Tu navegador no permitió copiar. Selecciona el texto y cópialo con Ctrl + C.</div>}
      {kind === "correo" && <p className="muted small-note">“Copiar con formato” conserva títulos y la tabla al pegar en Outlook. “Abrir en Outlook” crea el borrador con destinatarios y asunto (en texto simple).</p>}
    </section>
  );
}
