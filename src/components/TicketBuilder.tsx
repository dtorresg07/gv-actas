"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { outlookWebUrl, mailtoUrl } from "@/lib/acta/messages";
import {
  MODULOS, SOPORTE, TIPOS_TICKET, URGENCIAS, faltantes, isEmail, parseEmails, ticketBody, ticketSubject, ticketVacio, type Ticket,
} from "@/lib/tickets";
import { Send, X } from "./Icons";

const DRAFT = "gv-ticket:borrador";
const RECENT_CC = "gv-ticket:cc";
const load = <T,>(k: string, fb: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fb; } catch { return fb; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

// ---------- Dictado por voz (navegador) ----------
type Rec = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
function getRecognition(): Rec | null {
  if (typeof window === "undefined") return null;
  const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  const C = W.SpeechRecognition ?? W.webkitSpeechRecognition;
  return C ? new C() : null;
}

function useDictation(onFinal: (field: keyof Ticket, text: string) => void) {
  const [active, setActive] = useState<keyof Ticket | null>(null);
  const [interim, setInterim] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const rec = useRef<Rec | null>(null);
  useEffect(() => { setSupported(!!getRecognition()); }, []);

  function stop() { rec.current?.stop(); }
  function start(field: keyof Ticket) {
    if (active) { stop(); if (active === field) return; }
    const r = getRecognition();
    if (!r) { setSupported(false); return; }
    r.lang = "es-CO"; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let tmp = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) onFinal(field, res[0].transcript.trim());
        else tmp += res[0].transcript;
      }
      setInterim(tmp);
    };
    r.onerror = (e) => setErr(e.error === "not-allowed" ? "Permite el uso del micrófono en el navegador para dictar." : e.error === "no-speech" ? "No escuchamos nada. Intenta de nuevo." : "El dictado se detuvo. Intenta de nuevo.");
    r.onend = () => { setActive(null); setInterim(""); rec.current = null; };
    rec.current = r; setErr(null); setActive(field);
    try { r.start(); } catch { setActive(null); }
  }
  return { active, interim, err, supported, start, stop };
}

function Mic({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" className={`tk-mic ${on ? "on" : ""}`} onClick={onClick} aria-pressed={on} title={on ? "Detener dictado" : label}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" /></svg>
      <span>{on ? "Escuchando… toca para parar" : label}</span>
    </button>
  );
}

type Registro = { at: string; asunto: string; empresa: string; urgencia: string; cc: string[] };

export function TicketBuilder({ user }: { user: { name: string; email: string } }) {
  const [t, setT] = useState<Ticket>(ticketVacio);
  const [cc, setCc] = useState<string[]>([]);
  const [ccInput, setCcInput] = useState("");
  const [ccErr, setCcErr] = useState<string | null>(null);
  const [copiarme, setCopiarme] = useState(true);
  const [recent, setRecent] = useState<string[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  const [ia, setIa] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [iaErr, setIaErr] = useState<string | null>(null);
  const [hist, setHist] = useState<Registro[]>([]);
  const ready = useRef(false);
  const refs = useRef<Partial<Record<keyof Ticket, HTMLElement | null>>>({});

  // Borrador y copias recientes de este navegador.
  useEffect(() => {
    const d = load<{ t: Ticket; cc: string[]; copiarme: boolean } | null>(DRAFT, null);
    if (d) { setT({ ...ticketVacio(), ...d.t }); setCc(d.cc ?? []); setCopiarme(d.copiarme ?? true); }
    setRecent(load<string[]>(RECENT_CC, []));
    ready.current = true;
    fetch("/api/tickets/ordenar").then((r) => (r.ok ? r.json() : null)).then((d) => setIa(!!d?.ia)).catch(() => {});
    fetch("/api/tickets", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => d && setHist(d.tickets ?? [])).catch(() => {});
  }, []);
  useEffect(() => { if (ready.current) save(DRAFT, { t, cc, copiarme }); }, [t, cc, copiarme]);

  const set = <K extends keyof Ticket>(k: K, v: Ticket[K]) => setT((x) => ({ ...x, [k]: v }));
  const dict = useDictation((field, text) => setT((x) => {
    const cur = String(x[field] ?? "");
    const sep = !cur ? "" : field === "pasos" ? "\n" : /[.!?]$/.test(cur.trim()) ? " " : ". ";
    const piece = text.charAt(0).toUpperCase() + text.slice(1);
    return { ...x, [field]: `${cur.trimEnd()}${sep}${piece}` };
  }));

  const toList = useMemo(() => [SOPORTE], []);
  const ccFinal = useMemo(() => [...new Set([...(copiarme ? [user.email.toLowerCase()] : []), ...cc])], [cc, copiarme, user.email]);
  const subject = ticketSubject(t);
  const body = ticketBody(t, user);
  const falta = faltantes(t);
  const importantes = falta.filter((f) => f.importante);
  const total = 7;
  const pct = Math.round(((total - Math.min(total, falta.length)) / total) * 100);

  function addCc(raw: string) {
    const emails = parseEmails(raw);
    const bad = raw.split(/[\s,;]+/).filter((x) => x.trim() && !isEmail(x.replace(/^<|>$/g, "")));
    if (emails.length) setCc((c) => [...new Set([...c, ...emails])].filter((e) => e !== SOPORTE));
    setCcErr(bad.length ? `Revisa este correo: ${bad.join(", ")}` : null);
    if (!bad.length) setCcInput("");
  }

  function show(msg: string) { setFlash(msg); setTimeout(() => setFlash(null), 2400); }

  async function registrar() {
    const rec = { asunto: subject, empresa: t.empresa.trim(), urgencia: t.urgencia, cc: ccFinal };
    const nextRecent = [...new Set([...cc, ...recent])].slice(0, 8);
    setRecent(nextRecent); save(RECENT_CC, nextRecent);
    setHist((h) => [{ ...rec, at: new Date().toISOString() }, ...h].slice(0, 10));
    fetch("/api/tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rec) }).catch(() => {});
  }

  function openOutlook(kind: "web" | "desktop") {
    const m = { subject, text: body, html: "" };
    const url = kind === "web" ? outlookWebUrl(m, toList, ccFinal) : mailtoUrl(m, toList, ccFinal);
    registrar();
    if (kind === "web") window.open(url, "_blank", "noopener"); else window.location.href = url;
  }

  async function ordenar() {
    setOrdering(true); setIaErr(null);
    try {
      const r = await fetch("/api/tickets/ordenar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ relato: t.relato, empresa: t.empresa || undefined }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No pudimos ordenar el relato.");
      const c = d.campos as Partial<Ticket>;
      // Solo se llenan los campos vacíos: lo que la persona ya escribió manda.
      setT((x) => {
        const n = { ...x };
        (Object.keys(c) as (keyof Ticket)[]).forEach((k) => {
          const v = c[k];
          if (typeof v !== "string" || !v.trim()) return;
          if (k === "relato" || k === "tipo" || k === "urgencia" || !String(x[k] ?? "").trim()) (n as Record<string, unknown>)[k] = v.trim();
        });
        return n;
      });
      show("Listo: ordenamos tu relato. Revisa los datos antes de enviar.");
    } catch (e) { setIaErr((e as Error).message); } finally { setOrdering(false); }
  }

  function nuevo() {
    dict.stop();
    setT(ticketVacio()); setCc([]); setCcInput(""); setCcErr(null);
    try { localStorage.removeItem(DRAFT); } catch { /* nada */ }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const focus = (k: keyof Ticket) => { const el = refs.current[k]; el?.scrollIntoView({ behavior: "smooth", block: "center" }); (el as HTMLInputElement | null)?.focus?.(); };
  const reg = (k: keyof Ticket) => (el: HTMLElement | null) => { refs.current[k] = el; };
  const micFor = (k: keyof Ticket, label = "Dictar") => dict.supported && <Mic on={dict.active === k} onClick={() => dict.start(k)} label={label} />;
  const interimFor = (k: keyof Ticket) => dict.active === k && dict.interim && <div className="tk-interim">{dict.interim}…</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Soporte</div>
          <h1>Generar tickets</h1>
          <p>Cuéntanos qué pasa, hablando o escribiendo. Armamos un correo claro para Soporte y tú decides a quién copiar.</p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={nuevo}>Nuevo ticket</button>
      </div>

      <div className="tk-grid">
        <div className="tk-form">
          {/* 1. Relato */}
          <section className="card tk-step">
            <h3><span className="tk-n">1</span> ¿Qué está pasando?</h3>
            <p className="muted">Cuéntalo como se lo dirías a un compañero: qué pasa, a quién afecta y desde cuándo.</p>
            <textarea ref={reg("relato")} className="f tk-big" rows={6} value={t.relato} onChange={(e) => set("relato", e.target.value)}
              placeholder="Ej.: Desde ayer en la tarde los colaboradores de la sede Norte de Bacu Foods no pueden marcar desde la app. Sale un mensaje de error al tocar Marcar. Son unas 40 personas." />
            {interimFor("relato")}
            <div className="tk-row">
              {micFor("relato", "Dictar por voz")}
              {ia && <button type="button" className="btn btn-secondary btn-sm" disabled={ordering || t.relato.trim().length < 10} onClick={ordenar}>{ordering ? "Ordenando…" : "Ordenar mi relato con IA"}</button>}
            </div>
            {!dict.supported && <small className="muted">Tu navegador no permite dictar aquí. En Windows puedes dictar en cualquier campo con la tecla Windows + H; en Mac, presiona dos veces la tecla Fn.</small>}
            {dict.err && <small className="tk-err">{dict.err}</small>}
            {iaErr && <small className="tk-err">{iaErr}</small>}
          </section>

          {/* 2. Datos */}
          <section className="card tk-step">
            <h3><span className="tk-n">2</span> Datos del caso</h3>
            <div className="tk-two">
              <label className="tk-field"><span>Empresa</span>
                <input ref={reg("empresa")} className="f" value={t.empresa} onChange={(e) => set("empresa", e.target.value)} placeholder="Nombre del cliente" /></label>
              <label className="tk-field"><span>NIT / RUT <em>(opcional)</em></span>
                <input className="f" value={t.nit} onChange={(e) => set("nit", e.target.value)} placeholder="900123456" /></label>
            </div>
            <div className="tk-field"><span>Tipo de solicitud</span>
              <div className="tk-chips" role="radiogroup" aria-label="Tipo de solicitud">
                {TIPOS_TICKET.map((x) => (
                  <button key={x.id} type="button" role="radio" aria-checked={t.tipo === x.id} className={`tk-chip ${t.tipo === x.id ? "on" : ""}`} onClick={() => set("tipo", x.id)} title={x.hint}>{x.id}</button>
                ))}
              </div>
              <small className="muted">{TIPOS_TICKET.find((x) => x.id === t.tipo)?.hint}</small>
            </div>
            <label className="tk-field"><span>Módulo o producto</span>
              <select ref={reg("modulo")} className="f" value={t.modulo} onChange={(e) => set("modulo", e.target.value)}>
                <option value="">Elige una opción</option>
                {MODULOS.map((m) => <option key={m}>{m}</option>)}
              </select></label>
            <div className="tk-field"><span>Urgencia</span>
              <div className="tk-chips urg" role="radiogroup" aria-label="Urgencia">
                {URGENCIAS.map((u) => (
                  <button key={u.id} type="button" role="radio" aria-checked={t.urgencia === u.id} className={`tk-chip u-${u.id.toLowerCase()} ${t.urgencia === u.id ? "on" : ""}`} onClick={() => set("urgencia", u.id)}>{u.id}</button>
                ))}
              </div>
              <small className="muted">{URGENCIAS.find((u) => u.id === t.urgencia)?.hint}</small>
            </div>
            <div className="tk-two">
              <label className="tk-field"><span>¿A quién afecta?</span>
                <input ref={reg("afectados")} className="f" value={t.afectados} onChange={(e) => set("afectados", e.target.value)} placeholder="Una persona, una sede, toda la empresa…" /></label>
              <label className="tk-field"><span>¿Desde cuándo?</span>
                <input ref={reg("desde")} className="f" value={t.desde} onChange={(e) => set("desde", e.target.value)} placeholder="Ej.: desde ayer, 1 dic a las 3 p. m." /></label>
            </div>
          </section>

          {/* 3. Detalle */}
          <section className="card tk-step">
            <h3><span className="tk-n">3</span> Más detalle <em className="muted">(ayuda a resolver más rápido)</em></h3>
            <label className="tk-field"><span>Pasos para ver el problema <em>(uno por línea)</em></span>
              <textarea ref={reg("pasos")} className="f" rows={4} value={t.pasos} onChange={(e) => set("pasos", e.target.value)} placeholder={"Entrar a la app\nTocar Marcar\nAparece el error \"Sin conexión\""} /></label>
            {interimFor("pasos")}
            <div className="tk-row">{micFor("pasos", "Dictar pasos")}</div>
            <label className="tk-field"><span>¿Qué necesitas que haga Soporte?</span>
              <textarea ref={reg("esperado")} className="f" rows={3} value={t.esperado} onChange={(e) => set("esperado", e.target.value)} placeholder="Ej.: que los colaboradores puedan volver a marcar y recuperar las marcas de hoy." /></label>
            {interimFor("esperado")}
            <div className="tk-row">{micFor("esperado", "Dictar")}</div>
            <div className="tk-two">
              <label className="tk-field"><span>Contacto del cliente <em>(opcional)</em></span>
                <input className="f" value={t.contactoNombre} onChange={(e) => set("contactoNombre", e.target.value)} placeholder="Nombre y cargo" /></label>
              <label className="tk-field"><span>Correo o teléfono del contacto</span>
                <input className="f" value={t.contactoDato} onChange={(e) => set("contactoDato", e.target.value)} placeholder="nombre@cliente.com · 300 000 0000" /></label>
            </div>
            <label className="tk-field"><span>Resumen para el asunto <em>(opcional; si lo dejas vacío usamos la primera frase)</em></span>
              <input className="f" maxLength={90} value={t.resumen} onChange={(e) => set("resumen", e.target.value)} placeholder="Ej.: Sede Norte no puede marcar desde la app" /></label>
            <label className="check"><input type="checkbox" checked={t.evidencia} onChange={(e) => set("evidencia", e.target.checked)} /> Voy a adjuntar capturas o videos en el correo</label>
          </section>

          {/* 4. Copias */}
          <section className="card tk-step">
            <h3><span className="tk-n">4</span> ¿A quién copiamos?</h3>
            <div className="tk-field"><span>Para</span><div className="tk-to"><span className="tk-mail fixed">{SOPORTE}</span></div></div>
            <div className="tk-field"><span>Con copia (CC)</span>
              <div className="tk-to">
                {cc.map((e) => <span key={e} className="tk-mail">{e}<button type="button" aria-label={`Quitar ${e}`} onClick={() => setCc((c) => c.filter((x) => x !== e))}><X /></button></span>)}
                <input className="tk-cc-input" value={ccInput} onChange={(e) => { setCcInput(e.target.value); setCcErr(null); }}
                  onKeyDown={(e) => { if (["Enter", ",", ";", "Tab"].includes(e.key) && ccInput.trim()) { e.preventDefault(); addCc(ccInput); } else if (e.key === "Backspace" && !ccInput && cc.length) setCc((c) => c.slice(0, -1)); }}
                  onBlur={() => ccInput.trim() && addCc(ccInput)} onPaste={(e) => { const txt = e.clipboardData.getData("text"); if (/[,;\s]/.test(txt.trim())) { e.preventDefault(); addCc(txt); } }}
                  placeholder={cc.length ? "Agregar otro correo" : "Escribe un correo y presiona Enter"} aria-label="Agregar correo en copia" />
              </div>
              {ccErr && <small className="tk-err">{ccErr}</small>}
              {recent.filter((r) => !cc.includes(r)).length > 0 && (
                <div className="tk-recent"><small className="muted">Copiados antes:</small>
                  {recent.filter((r) => !cc.includes(r)).map((r) => <button key={r} type="button" className="tk-chip sm" onClick={() => setCc((c) => [...c, r])}>+ {r}</button>)}
                </div>
              )}
            </div>
            <label className="check"><input type="checkbox" checked={copiarme} onChange={(e) => setCopiarme(e.target.checked)} /> Copiarme a mí ({user.email})</label>
          </section>
        </div>

        {/* Vista previa y envío */}
        <aside className="tk-side">
          <div className="card tk-preview">
            <div className="tk-meter">
              <div className="tk-meter-top">
                <b>{importantes.length ? `Faltan ${importantes.length} dato${importantes.length > 1 ? "s" : ""} clave` : falta.length ? "Casi listo" : "Listo para enviar"}</b>
                <span>{pct}%</span>
              </div>
              <div className="tk-bar"><span style={{ width: `${pct}%` }} className={importantes.length ? "low" : falta.length ? "mid" : "ok"} /></div>
              {falta.length > 0 && (
                <ul className="tk-missing">
                  {falta.slice(0, 4).map((f) => <li key={f.campo}><button type="button" className="link-btn small" onClick={() => focus(f.campo)}>{f.importante ? "• " : "◦ "}{f.texto}</button></li>)}
                </ul>
              )}
            </div>
            <div className="tk-mailbox">
              <div className="tk-meta"><span>Para</span><b>{SOPORTE}</b></div>
              {ccFinal.length > 0 && <div className="tk-meta"><span>CC</span><b>{ccFinal.join("; ")}</b></div>}
              <div className="tk-meta"><span>Asunto</span><b>{subject}</b></div>
              <pre className="tk-body">{body}</pre>
            </div>
            <div className="tk-actions">
              <button className="btn btn-primary" disabled={importantes.length > 0} onClick={() => openOutlook("web")}><Send /> Abrir en Outlook</button>
              <div className="tk-actions-2">
                <button className="btn btn-secondary btn-sm" disabled={importantes.length > 0} onClick={() => openOutlook("desktop")}>Outlook de escritorio</button>
                <button className="btn btn-secondary btn-sm" onClick={async () => show((await copy(subject)) ? "Asunto copiado." : "No se pudo copiar.")}>Copiar asunto</button>
                <button className="btn btn-secondary btn-sm" onClick={async () => { if (await copy(`Para: ${SOPORTE}${ccFinal.length ? `\nCC: ${ccFinal.join("; ")}` : ""}\nAsunto: ${subject}\n\n${body}`)) { registrar(); show("Correo copiado. Pégalo en Outlook."); } else show("No se pudo copiar."); }}>Copiar todo</button>
              </div>
              {importantes.length > 0 && <small className="muted">Completa los datos clave para abrirlo en Outlook. Igual puedes copiar el texto.</small>}
              {t.evidencia && <small className="tk-tip">📎 Recuerda adjuntar las capturas en Outlook antes de enviar.</small>}
              {flash && <div className="notice ok" role="status">{flash}</div>}
            </div>
          </div>

          {hist.length > 0 && (
            <div className="card tk-hist">
              <h4>Tus últimos tickets</h4>
              <ul>{hist.slice(0, 5).map((h, i) => (
                <li key={`${h.at}-${i}`}><b>{h.empresa || "Sin empresa"}</b> · {h.urgencia}<small>{new Date(h.at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {h.asunto.replace(/^Ticket \| /, "").slice(0, 70)}</small></li>
              ))}</ul>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
