"use client";
import { PageHero } from "./PageHero";
import { useEffect, useMemo, useRef, useState } from "react";
import { outlookWebUrl, mailtoUrl } from "@/lib/acta/messages";
import { enlaceClaude, leerRespuesta, promptClaude } from "@/lib/ticketsClaude";
import {
  MODULOS, PEDIR, RIESGOS, SOPORTE, TIPOS_TICKET, URGENCIAS, buildEml, mejorarRelato, pedirSugerido, siguientePaso, faltantes, isEmail, parseEmails, ticketBody, ticketSubject, ticketVacio, type Ticket,
} from "@/lib/tickets";
import { Send, X } from "./Icons";
import { connectZoho, useConnections } from "./useConnections";
import { TicketTabs } from "./TicketTabs";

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

const MAX_TOTAL = 20 * 1024 * 1024; // Outlook suele aceptar hasta 20-25 MB por correo
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
type Archivo = { id: string; file: File; url: string | null };
const toBase64 = (f: File) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] ?? "");
  r.onerror = () => rej(r.error);
  r.readAsDataURL(f);
});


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
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [base, setBase] = useState<{ por: string; propio: boolean } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const conn = useConnections();
  const pedirTocado = useRef(false);
  const [files, setFiles] = useState<Archivo[]>([]);
  const [drag, setDrag] = useState(false);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const ready = useRef(false);
  const refs = useRef<Partial<Record<keyof Ticket, HTMLElement | null>>>({});

  // Borrador y copias recientes de este navegador.
  useEffect(() => {
    setRecent(load<string[]>(RECENT_CC, []));
    fetch("/api/tickets/ordenar").then((r) => (r.ok ? r.json() : null)).then((d) => setIa(!!d?.ia)).catch(() => {});
    // ?id=… abre un ticket del respaldo (el propio para seguir editándolo, o el de otra persona como base).
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) {
      fetch(`/api/tickets/${encodeURIComponent(id)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
        const g = d?.ticket;
        if (g) {
          const propio = g.creadoPor.email === user.email.toLowerCase();
          setT({ ...ticketVacio(), ...g.ticket });
          setCc((g.cc as string[]).filter((e) => e !== user.email.toLowerCase()));
          setTicketId(propio ? g.id : null); setBase({ por: g.creadoPor.name, propio }); setSavedAt(propio ? g.actualizadoAt : null);
        }
        window.history.replaceState(null, "", "/tickets");
      }).finally(() => { ready.current = true; });
      return;
    }
    const d = load<{ t: Ticket; cc: string[]; copiarme: boolean; id?: string | null } | null>(DRAFT, null);
    if (d) { setT({ ...ticketVacio(), ...d.t }); setCc(d.cc ?? []); setCopiarme(d.copiarme ?? true); setTicketId(d.id ?? null); }
    ready.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (ready.current) save(DRAFT, { t, cc, copiarme, id: ticketId }); }, [t, cc, copiarme, ticketId]);
  // Qué pedirle a Soporte: se sugiere según el tipo de caso hasta que la persona lo ajuste.
  useEffect(() => {
    if (pedirTocado.current) return;
    const sug = pedirSugerido(t);
    if (sug.join() !== (t.pedir ?? []).join()) setT((x) => ({ ...x, pedir: sug }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.tipo, t.relato]);

  const set = <K extends keyof Ticket>(k: K, v: Ticket[K]) => setT((x) => ({ ...x, [k]: v }));

  function addFiles(list: FileList | File[]) {
    const arr = Array.from(list).filter((f) => f.size > 0);
    if (!arr.length) return;
    setFiles((cur) => {
      let total = cur.reduce((n, a) => n + a.file.size, 0);
      const next = [...cur];
      const skipped: string[] = [];
      arr.forEach((f, i) => {
        if (total + f.size > MAX_TOTAL) { skipped.push(f.name); return; }
        total += f.size;
        const name = f.name && f.name !== "image.png" ? f.name : `captura-${new Date().toTimeString().slice(0, 8).replace(/:/g, "")}-${i + 1}.png`;
        const file = name === f.name ? f : new File([f], name, { type: f.type });
        next.push({ id: `${Date.now()}-${i}-${name}`, file, url: f.type.startsWith("image/") ? URL.createObjectURL(f) : null });
      });
      setFileErr(skipped.length ? `No cabe en el correo (máximo 20 MB en total): ${skipped.join(", ")}. Compártelo por OneDrive y pega el enlace en el relato.` : null);
      return next;
    });
    setT((x) => ({ ...x, evidencia: true }));
  }
  function removeFile(id: string) {
    setFiles((cur) => { const f = cur.find((a) => a.id === id); if (f?.url) URL.revokeObjectURL(f.url); return cur.filter((a) => a.id !== id); });
  }
  // Pegar una captura (Ctrl + V) en cualquier parte de la página la agrega como evidencia.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (imgs.length) { e.preventDefault(); addFiles(imgs); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dict = useDictation((field, text) => setT((x) => {
    const cur = String(x[field] ?? "");
    const sep = !cur ? "" : field === "pasos" ? "\n" : /[.!?]$/.test(cur.trim()) ? " " : ". ";
    const piece = text.charAt(0).toUpperCase() + text.slice(1);
    return { ...x, [field]: `${cur.trimEnd()}${sep}${piece}` };
  }));

  const toList = useMemo(() => [SOPORTE], []);
  const subject = ticketSubject(t);
  const body = ticketBody(t, user, files.map((f) => f.file.name));
  const totalSize = files.reduce((n, a) => n + a.file.size, 0);
  const sp = siguientePaso(t);
  const falta = faltantes(t);
  const importantes = falta.filter((f) => f.importante);
  const total = 8;
  const pct = Math.round(((total - Math.min(total, falta.length)) / total) * 100);

  /* ---------- Cuenta de Zoho CRM por NIT (obligatorio) ---------- */
  type CuentaNit = { id: string; name: string; kam: string; kamEmail?: string; css: string; segment: string; varias: boolean; contactos?: { nombre: string; correo: string }[] };
  const [nitBusca, setNitBusca] = useState<{ estado: "idle" | "buscando" | "ok" | "no" | "error"; cuenta?: CuentaNit; msg?: string; nit?: string }>({ estado: "idle" });
  const kamEmail = nitBusca.estado === "ok" ? nitBusca.cuenta?.kamEmail ?? "" : "";
  const ccFinal = useMemo(() => [...new Set([...(copiarme && kamEmail ? [kamEmail] : []), ...cc])], [cc, copiarme, kamEmail]);
  async function buscarNit(nit = t.nit) {
    const d = String(nit ?? "").replace(/\D/g, "");
    if (d.length < 6) { setNitBusca({ estado: "error", msg: "Escribe el NIT completo, sin dígito de verificación (mínimo 6 dígitos)." }); return; }
    if (nitBusca.nit === d && (nitBusca.estado === "ok" || nitBusca.estado === "buscando")) return;
    setNitBusca({ estado: "buscando", nit: d });
    try {
      const r = await fetch(`/api/tickets/cuenta-nit?nit=${encodeURIComponent(d)}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "No pudimos buscar en Zoho CRM.");
      if (!j.cuenta) { setNitBusca({ estado: "no", nit: d }); setT((x) => ({ ...x, zohoId: "" })); return; }
      const c = j.cuenta as CuentaNit;
      setNitBusca({ estado: "ok", cuenta: c, nit: d });
      setT((x) => ({ ...x, empresa: c.name, zohoId: c.id }));
    } catch (e) { setNitBusca({ estado: "error", msg: (e as Error).message, nit: d }); }
  }
  // Busca sola cuando el NIT ya tiene 9 dígitos o más.
  useEffect(() => {
    const d = String(t.nit ?? "").replace(/\D/g, "");
    if (d.length < 9 || !conn.zoho) return;
    const h = setTimeout(() => void buscarNit(t.nit), 600);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.nit, conn.zoho]);

  function addCc(raw: string) {
    const emails = parseEmails(raw);
    const bad = raw.split(/[\s,;]+/).filter((x) => x.trim() && !isEmail(x.replace(/^<|>$/g, "")));
    if (emails.length) setCc((c) => [...new Set([...c, ...emails])].filter((e) => e !== SOPORTE));
    setCcErr(bad.length ? `Revisa este correo: ${bad.join(", ")}` : null);
    if (!bad.length) setCcInput("");
  }

  function show(msg: string) { setFlash(msg); setTimeout(() => setFlash(null), 2400); }

  /** Respaldo: guarda el ticket completo como borrador (asunto, correo, copias, datos, quién y cuándo). */
  async function registrar(accion = "Guardado como borrador", aviso = false) {
    const nextRecent = [...new Set([...cc, ...recent])].slice(0, 8);
    setRecent(nextRecent); save(RECENT_CC, nextRecent);
    setSaving(true);
    try {
      const r = await fetch("/api/tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        id: ticketId ?? undefined, asunto: subject, cuerpo: body, cc: ccFinal, ticket: t, accion,
        adjuntos: files.map((f) => ({ name: f.file.name, size: f.file.size })),
      }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No se pudo guardar el borrador.");
      setTicketId(d.id); setSavedAt(new Date().toISOString()); setBase((b) => (b ? { ...b, propio: true } : b));
      if (aviso) show("Borrador guardado. Lo encuentras en «Borradores».");
    } catch (e) { if (aviso) show((e as Error).message); } finally { setSaving(false); }
  }

  function openOutlook(kind: "web" | "desktop") {
    const m = { subject, text: body, html: "" };
    const url = kind === "web" ? outlookWebUrl(m, toList, ccFinal) : mailtoUrl(m, toList, ccFinal);
    registrar(kind === "web" ? "Abierto en Outlook web" : "Abierto en Outlook de escritorio");
    if (kind === "web") window.open(url, "_blank", "noopener"); else window.location.href = url;
  }

  async function descargarEml() {
    try {
      const attachments = await Promise.all(files.map(async (a) => ({ name: a.file.name, type: a.file.type, base64: await toBase64(a.file) })));
      const eml = buildEml({ to: toList, cc: ccFinal, subject, text: body, attachments });
      const blob = new Blob([eml], { type: "message/rfc822" });
      const url = URL.createObjectURL(blob);
      const el = document.createElement("a");
      el.href = url; el.download = `Ticket ${(t.empresa.trim() || "Soporte").replace(/[\\/:*?"<>|]/g, "")}.eml`;
      document.body.appendChild(el); el.click(); el.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      registrar("Descargado para Outlook con adjuntos");
      show("Borrador descargado. Ábrelo: se abre en Outlook con los adjuntos, listo para enviar.");
    } catch { show("No pudimos preparar los adjuntos. Intenta de nuevo."); }
  }

  /** Propuesta de redacción: se muestra antes de aplicarla, para que la persona decida. */
  type Propuesta = { campos: Partial<Ticket>; cambios: string[]; fuente: "ia" | "reglas" | "claude"; preguntas?: string[]; pedir?: string[]; aviso?: string };
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [antes, setAntes] = useState<Ticket | null>(null);

  async function mejorar() {
    dict.stop();
    setOrdering(true); setIaErr(null);
    const local = (): Propuesta => {
      const m = mejorarRelato(t.relato, t);
      const { cambios, ...campos } = m;
      return { campos: Object.fromEntries(Object.entries(campos).filter(([, v]) => typeof v === "string" && v.trim())) as Partial<Ticket>, cambios, fuente: "reglas" };
    };
    try {
      if (!ia) { setPropuesta({ ...local(), aviso: "La IA no está activada en la app, así que solo ordenamos el texto con reglas básicas (sin análisis)." }); return; }
      const r = await fetch("/api/tickets/ordenar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ relato: t.relato, empresa: t.empresa || undefined }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "IA no disponible");
      const c = d.campos as Partial<Ticket> & { preguntas?: string[]; pedir?: string[] };
      const campos: Partial<Ticket> = {};
      const cambios = ["Analizamos el caso y reescribimos el relato con el vocabulario de la plataforma."];
      (Object.keys(c) as (keyof Ticket)[]).forEach((k) => {
        if ((k as string) === "preguntas" || k === "pedir") return;
        const v = c[k];
        if (typeof v !== "string" || !v.trim()) return;
        if (k === "relato" || k === "tipo" || k === "urgencia" ? v.trim() !== String(t[k]).trim() : !String(t[k] ?? "").trim()) (campos as Record<string, unknown>)[k] = v.trim();
      });
      if (campos.esperado) cambios.push("Separamos lo que necesitas de Soporte.");
      if (campos.desde || campos.afectados) cambios.push("Completamos desde cuándo pasa y a quién afecta.");
      if (campos.urgencia) cambios.push(`Sugerimos urgencia ${campos.urgencia}. Cámbiala si no corresponde.`);
      if (campos.hipotesis) cambios.push("Propusimos posibles causas para que Soporte sepa por dónde empezar.");
      const pedir = !pedirTocado.current && c.pedir?.length ? c.pedir : undefined;
      if (pedir) cambios.push("Elegimos qué pedirle a Soporte en su respuesta.");
      setPropuesta({ campos, cambios, fuente: "ia", preguntas: c.preguntas ?? [], pedir });
    } catch (e) {
      // Si la IA falla, igual ordenamos con las reglas, pero lo decimos.
      setPropuesta({ ...local(), aviso: `La IA no respondió (${(e as Error).message}). Por ahora solo ordenamos el texto con reglas básicas; vuelve a intentarlo en un momento para el análisis completo.` });
    } finally { setOrdering(false); }
  }

  /* ---------- Mejorar con Claude (cuenta propia en claude.ai, también la gratuita) ---------- */
  const [claude, setClaude] = useState<{ mapa: Record<string, string>; copiado: boolean } | null>(null);
  const [claudeTxt, setClaudeTxt] = useState("");
  const [claudeErr, setClaudeErr] = useState<string | null>(null);

  async function abrirClaude() {
    dict.stop(); setClaudeErr(null); setPropuesta(null);
    const { prompt, mapa } = promptClaude(t.relato, t.empresa || undefined);
    let copiado = false;
    try { await navigator.clipboard.writeText(prompt); copiado = true; } catch { /* sin permiso de portapapeles */ }
    try { sessionStorage.setItem("gv-claude-mapa", JSON.stringify(mapa)); } catch { /* nada */ }
    window.open(enlaceClaude(prompt), "_blank", "noopener");
    setClaude({ mapa, copiado }); setClaudeTxt("");
  }

  /** ¿El texto es una respuesta de Claude con nuestro formato (y no el mensaje que le enviamos)? */
  const esRespuestaClaude = (x: string) => /^\s*\**\s*RELATO\s*:/im.test(x) && !/Responde SOLO con estas líneas/i.test(x);

  /** Lee el portapapeles: si ya copiaste la respuesta de Claude, se usa sola. */
  async function traerDelPortapapeles(manual: boolean) {
    try {
      const x = await navigator.clipboard.readText();
      if (esRespuestaClaude(x)) { usarClaude(x); return true; }
      if (manual) setClaudeErr("En el portapapeles no hay una respuesta de Claude todavía. En Claude, pulsa el botón Copiar que aparece debajo de su respuesta y vuelve aquí.");
    } catch {
      if (manual) setClaudeErr("Tu navegador no nos dejó leer lo copiado. Permite el acceso al portapapeles o pega la respuesta abajo.");
    }
    return false;
  }

  // Al volver a esta pestaña después de copiar en Claude, la respuesta se carga sola.
  useEffect(() => {
    if (!claude) return;
    const alVolver = () => { if (document.visibilityState === "visible") void traerDelPortapapeles(false); };
    window.addEventListener("focus", alVolver);
    document.addEventListener("visibilitychange", alVolver);
    return () => { window.removeEventListener("focus", alVolver); document.removeEventListener("visibilitychange", alVolver); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claude]);

  // Si se pega la respuesta, se revisa sola sin pulsar ningún botón.
  useEffect(() => {
    if (claude && esRespuestaClaude(claudeTxt)) { const h = setTimeout(() => usarClaude(claudeTxt), 400); return () => clearTimeout(h); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claudeTxt]);

  function usarClaude(texto: string = claudeTxt) {
    let mapa = claude?.mapa ?? {};
    if (!Object.keys(mapa).length) { try { mapa = JSON.parse(sessionStorage.getItem("gv-claude-mapa") ?? "{}"); } catch { /* nada */ } }
    const c = leerRespuesta(texto, mapa) as Partial<Ticket>;
    if (!c.relato) { setClaudeErr("No encontramos la línea RELATO en lo que pegaste. Copia la respuesta completa de Claude e inténtalo de nuevo."); return; }
    const campos: Partial<Ticket> = {};
    (Object.keys(c) as (keyof Ticket)[]).forEach((k) => {
      const v = c[k];
      if (typeof v !== "string" || !v.trim()) return;
      if (k === "relato" || k === "tipo" || k === "urgencia" ? v.trim() !== String(t[k] ?? "").trim() : !String(t[k] ?? "").trim()) (campos as Record<string, unknown>)[k] = v.trim();
    });
    const cambios = ["Claude reescribió tu relato en lenguaje claro y cercano."];
    if (campos.esperado) cambios.push("Separó lo que necesitas de Soporte.");
    if (campos.pasos || campos.comportamientoEsperado) cambios.push("Armó el diagnóstico para Soporte.");
    if (campos.urgencia) cambios.push(`Sugirió urgencia ${campos.urgencia}. Cámbiala si no corresponde.`);
    cambios.push("Solo llenamos los campos que tenías vacíos; lo que ya escribiste no se toca.");
    setPropuesta({ campos, cambios, fuente: "claude" }); setClaude(null); setClaudeTxt(""); setClaudeErr(null);
  }

  function aplicar() {
    if (!propuesta) return;
    setAntes(t);
    setT((x) => ({ ...x, ...propuesta.campos, ...(propuesta.pedir ? { pedir: propuesta.pedir } : {}) }));
    setPropuesta(null);
    show("Listo: tu relato quedó más claro. Revísalo antes de enviar.");
  }

  function nuevo() {
    dict.stop();
    setT(ticketVacio()); setCc([]); setCcInput(""); setCcErr(null); setTicketId(null); setBase(null); setSavedAt(null); pedirTocado.current = false;
    files.forEach((f) => f.url && URL.revokeObjectURL(f.url)); setFiles([]); setFileErr(null);
    try { localStorage.removeItem(DRAFT); } catch { /* nada */ }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const focus = (k: keyof Ticket) => { const el = refs.current[k]; el?.scrollIntoView({ behavior: "smooth", block: "center" }); (el as HTMLInputElement | null)?.focus?.(); };
  const reg = (k: keyof Ticket) => (el: HTMLElement | null) => { refs.current[k] = el; };
  const micFor = (k: keyof Ticket, label = "Dictar") => dict.supported && <Mic on={dict.active === k} onClick={() => dict.start(k)} label={label} />;
  const interimFor = (k: keyof Ticket) => dict.active === k && dict.interim && <div className="tk-interim">{dict.interim}…</div>;

  return (
    <>
      <PageHero eyebrow="Soporte" title="Generar tickets" lead="Cuéntanos qué pasa, hablando o escribiendo. Armamos un correo claro para Soporte y tú decides a quién copiar.">
        <button className="btn btn-secondary btn-sm" onClick={nuevo}>Nuevo ticket</button>
      </PageHero>
      <TicketTabs active="nuevo" />
      {base && (
        <div className="notice" style={{ marginBottom: 14 }}>
          {base.propio ? <>Estás editando tu borrador guardado. Los cambios se guardan en el mismo ticket.</> : <>Usas como base el ticket de <b>{base.por}</b>. Al guardar se crea un ticket nuevo a tu nombre.</>}
        </div>
      )}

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
              <button type="button" className="btn btn-blue btn-sm tk-magic" disabled={ordering || t.relato.trim().length < 15} onClick={mejorar}
                title="Ordena tus ideas, corrige el dictado y deja el texto claro y cercano">{ordering ? "Organizando…" : "✨ Organizar y mejorar redacción"}</button>
              <button type="button" className="btn btn-secondary btn-sm tk-claude" disabled={t.relato.trim().length < 15} onClick={abrirClaude}
                title="Abre Claude con tu cuenta (la gratuita sirve) y mejora el ticket ahí">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></svg>
                Mejorar con Claude
              </button>
              {antes && !propuesta && <button type="button" className="link-btn small" onClick={() => { setT(antes); setAntes(null); }}>Deshacer</button>}
            </div>
            {claude && (
              <div className="tk-claude-box" role="region" aria-label="Mejorar con Claude">
                <div className="tk-proposal-head"><b>Mejora tu ticket con Claude</b><button type="button" className="link-btn small" onClick={() => setClaude(null)}>Cerrar</button></div>
                <ol className="tk-claude-steps">
                  <li>En la pestaña que abrimos, <b>inicia sesión en Claude</b> con tu cuenta. La cuenta gratuita sirve.</li>
                  <li>El mensaje ya va escrito. Solo pulsa <b>Enviar</b>.{claude.copiado && <> Si no aparece, pégalo con <kbd>Ctrl</kbd>+<kbd>V</kbd>: ya lo copiamos.</>}</li>
                  <li>Cuando Claude termine, pulsa su botón <b>Copiar</b> (debajo de la respuesta) y vuelve a esta pestaña. <b>La respuesta se carga sola.</b></li>
                </ol>
                <div className="tk-row"><button type="button" className="btn btn-primary btn-sm" onClick={() => void traerDelPortapapeles(true)}>Traer la respuesta de Claude</button><small className="muted">Si no se cargó sola, pulsa aquí o pégala abajo.</small></div>
                <textarea className="f" rows={3} value={claudeTxt} onChange={(e) => setClaudeTxt(e.target.value)} placeholder={"RELATO: …\nLO QUE NECESITO DE SOPORTE: …"} aria-label="Respuesta de Claude" />
                {claudeErr && <small className="tk-err">{claudeErr}</small>}
                <div className="tk-row">
                  <button type="button" className="btn btn-secondary btn-sm" disabled={claudeTxt.trim().length < 10} onClick={() => usarClaude()}>Revisar la versión de Claude</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={abrirClaude}>Abrir Claude de nuevo</button>
                </div>
                <small className="muted">Antes de enviarlo a Claude ocultamos correos y números de teléfono o documentos; al pegar la respuesta los volvemos a poner.</small>
              </div>
            )}
            {propuesta && (
              <div className="tk-proposal" role="region" aria-label="Propuesta de redacción">
                <div className="tk-proposal-head"><b>Así queda más claro</b><small className="muted">{propuesta.fuente === "claude" ? "Redactado con Claude" : propuesta.fuente === "ia" ? "Redactado con IA" : "Ordenado automáticamente"}</small></div>
                <p className="tk-proposal-text">{propuesta.campos.relato ?? t.relato}</p>
                {propuesta.aviso && <div className="notice warn" style={{ margin: "8px 0" }}>{propuesta.aviso}</div>}
                {propuesta.campos.resumen && <p className="tk-proposal-text"><b>Título:</b> {propuesta.campos.resumen}</p>}
                {Object.keys(propuesta.campos).some((k) => k !== "relato") && (
                  <dl className="tk-proposal-data">
                    {propuesta.campos.esperado && <><dt>Lo que necesitas de Soporte</dt><dd>{propuesta.campos.esperado}</dd></>}
                    {propuesta.campos.desde && <><dt>Desde cuándo</dt><dd>{propuesta.campos.desde}</dd></>}
                    {propuesta.campos.afectados && <><dt>A quién afecta</dt><dd>{propuesta.campos.afectados}</dd></>}
                    {propuesta.campos.urgencia && <><dt>Urgencia sugerida</dt><dd>{propuesta.campos.urgencia}</dd></>}
                    {propuesta.campos.pasos && <><dt>Pasos</dt><dd style={{ whiteSpace: "pre-line" }}>{propuesta.campos.pasos}</dd></>}
                    {propuesta.campos.comportamientoEsperado && <><dt>Cómo debería funcionar</dt><dd>{propuesta.campos.comportamientoEsperado}</dd></>}
                    {propuesta.campos.validaciones && <><dt>Lo que ya revisaste</dt><dd>{propuesta.campos.validaciones}</dd></>}
                    {propuesta.campos.hipotesis && <><dt>Posibles causas a revisar</dt><dd style={{ whiteSpace: "pre-line" }}>{propuesta.campos.hipotesis}</dd></>}
                    {propuesta.campos.antecedentes && <><dt>Antecedentes</dt><dd>{propuesta.campos.antecedentes}</dd></>}
                    {propuesta.campos.impacto && <><dt>Impacto</dt><dd>{propuesta.campos.impacto}</dd></>}
                    {propuesta.campos.riesgo && <><dt>Relación con el cliente</dt><dd>{propuesta.campos.riesgo}</dd></>}
                    {propuesta.campos.tipo && <><dt>Tipo de solicitud</dt><dd>{propuesta.campos.tipo}</dd></>}
                  </dl>
                )}
                {!!propuesta.preguntas?.length && (
                  <div className="tk-faltan"><b>Para que Soporte no te devuelva el ticket, averigua:</b><ul>{propuesta.preguntas.map((q) => <li key={q}>{q}</li>)}</ul><small className="muted">Cuando tengas las respuestas, agrégalas a tu relato y vuelve a pulsar «Organizar y mejorar».</small></div>
                )}
                <ul className="tk-proposal-list">{propuesta.cambios.map((c) => <li key={c}>{c}</li>)}</ul>
                <div className="tk-row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={aplicar}>Usar esta versión</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPropuesta(null)}>Seguir con la mía</button>
                </div>
              </div>
            )}
            {!dict.supported && <small className="muted">Tu navegador no permite dictar aquí. En Windows puedes dictar en cualquier campo con la tecla Windows + H; en Mac, presiona dos veces la tecla Fn.</small>}
            {dict.err && <small className="tk-err">{dict.err}</small>}
            {iaErr && <small className="tk-err">{iaErr}</small>}
          </section>

          {/* 2. Datos */}
          <section className="card tk-step">
            <h3><span className="tk-n">2</span> Datos del caso</h3>
            <div className="tk-two">
              <div className="tk-field" ref={reg("nit")}><span>NIT de la empresa <em className="tk-req">(obligatorio)</em></span>
                <div className="tk-nit">
                  <input className="f" inputMode="numeric" value={t.nit} onChange={(e) => set("nit", e.target.value)} onBlur={() => conn.zoho && String(t.nit).replace(/\D/g, "").length >= 6 && void buscarNit()} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void buscarNit(); } }} placeholder="900123456" aria-required="true" />
                  {conn.zoho && <button type="button" className="btn btn-secondary btn-sm" onClick={() => void buscarNit()} disabled={nitBusca.estado === "buscando"}>{nitBusca.estado === "buscando" ? "Buscando…" : "Buscar en CRM"}</button>}
                </div>
                {nitBusca.estado === "ok" && nitBusca.cuenta && (
                  <div className="tk-cuenta"><b>✓ {nitBusca.cuenta.name}</b><small>{[nitBusca.cuenta.kam ? `KAM ${nitBusca.cuenta.kam}` : "Sin KAM", nitBusca.cuenta.css ? `CSS ${nitBusca.cuenta.css}` : "", nitBusca.cuenta.segment].filter(Boolean).join(" · ")}{nitBusca.cuenta.varias ? " · Hay más de una cuenta con este NIT: tomamos la que tiene CSS asignado." : ""}</small></div>
                )}
                {nitBusca.estado === "no" && <small className="tk-err">No encontramos una cuenta con el NIT {nitBusca.nit} en Zoho CRM. Revisa el número o escribe el nombre de la empresa a mano.</small>}
                {nitBusca.estado === "error" && <small className="tk-err">{nitBusca.msg}</small>}
                {conn.zoho === false && conn.zohoMode !== "off" && <button type="button" className="link-btn small" onClick={connectZoho}>Conecta Zoho para traer la cuenta por NIT</button>}
              </div>
              <label className="tk-field" ref={reg("empresa")}><span>Empresa {nitBusca.estado === "ok" && <em>(de Zoho CRM)</em>}</span>
                <input className="f" value={t.empresa} readOnly={nitBusca.estado === "ok"} onChange={(e) => setT((x) => ({ ...x, empresa: e.target.value, zohoId: "" }))} placeholder={conn.zoho ? "Se llena sola con el NIT" : "Nombre del cliente"} /></label>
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
            <div className="tk-field"><span>¿Cómo está la relación con el cliente?</span>
              <div className="tk-chips" role="radiogroup" aria-label="Riesgo de la cuenta">
                {RIESGOS.map((r) => (
                  <button key={r.id} type="button" role="radio" aria-checked={t.riesgo === r.id} className={`tk-chip ${r.id === "Riesgo de cancelación" ? "u-urgente" : r.id === "Cliente inconforme" ? "u-alta" : ""} ${t.riesgo === r.id ? "on" : ""}`} onClick={() => set("riesgo", r.id)}>{r.id}</button>
                ))}
              </div>
              <small className="muted">{RIESGOS.find((r) => r.id === t.riesgo)?.hint}</small>
            </div>
            <div className="tk-two">
              <label className="tk-field"><span>¿A quién afecta?</span>
                <input ref={reg("afectados")} className="f" value={t.afectados} onChange={(e) => set("afectados", e.target.value)} placeholder="Una persona, una sede, toda la empresa…" /></label>
              <label className="tk-field"><span>¿Desde cuándo?</span>
                <input ref={reg("desde")} className="f" value={t.desde} onChange={(e) => set("desde", e.target.value)} placeholder="Ej.: desde ayer, 1 dic a las 3 p. m." /></label>
            </div>
          </section>

          {/* 3. Detalle para el diagnóstico */}
          <section className="card tk-step">
            <h3><span className="tk-n">3</span> Diagnóstico <em className="muted">(cómo verlo y qué ya revisaste)</em></h3>
            {t.tipo === "Error o falla" && (
              <label className="tk-field"><span>¿Cómo debería funcionar?</span>
                <textarea ref={reg("comportamientoEsperado")} className="f" rows={2} value={t.comportamientoEsperado} onChange={(e) => set("comportamientoEsperado", e.target.value)} placeholder="Ej.: al tocar Marcar, la marca debería quedar registrada y verse en el reporte de asistencia." /></label>
            )}
            <label className="tk-field"><span>Pasos para verlo <em>(uno por línea)</em></span>
              <textarea ref={reg("pasos")} className="f" rows={3} value={t.pasos} onChange={(e) => set("pasos", e.target.value)} placeholder={"Entrar a la app\nTocar Marcar\nAparece el error \"Sin conexión\""} /></label>
            {interimFor("pasos")}
            <div className="tk-row">{micFor("pasos", "Dictar pasos")}</div>
            <label className="tk-field"><span>¿Qué ya revisaste?</span>
              <textarea ref={reg("validaciones")} className="f" rows={2} value={t.validaciones} onChange={(e) => set("validaciones", e.target.value)} placeholder="Ej.: confirmamos que el internet funciona y que el colaborador está activo y con turno asignado." /></label>
            {interimFor("validaciones")}
            <div className="tk-row">{micFor("validaciones", "Dictar")}</div>
            <label className="tk-field"><span>Posibles causas <em>(una por línea; la IA las sugiere)</em></span>
              <textarea className="f" rows={2} value={t.hipotesis ?? ""} onChange={(e) => set("hipotesis", e.target.value)} placeholder="Ej.: Revisar si el colaborador tiene turno asignado esa semana." /></label>
            <label className="tk-field"><span>Antecedentes <em>(opcional)</em></span>
              <textarea ref={reg("antecedentes")} className="f" rows={2} value={t.antecedentes} onChange={(e) => set("antecedentes", e.target.value)} placeholder="Ej.: en octubre se reportó algo parecido (ticket #1234) y se solucionó actualizando la app." /></label>
          </section>

          {/* 4. Solicitud */}
          <section className="card tk-step">
            <h3><span className="tk-n">4</span> ¿Qué necesitas de Soporte?</h3>
            <label className="tk-field"><span>¿Cómo afecta al cliente?</span>
              <textarea ref={reg("impacto")} className="f" rows={2} value={t.impacto} onChange={(e) => set("impacto", e.target.value)} placeholder="Ej.: sin las marcas no pueden liquidar la nómina del viernes." /></label>
            <label className="tk-field"><span>¿Qué debe hacer Soporte?</span>
              <textarea ref={reg("esperado")} className="f" rows={2} value={t.esperado} onChange={(e) => set("esperado", e.target.value)} placeholder="Ej.: revisar por qué no se registran las marcas y recuperar las de hoy." /></label>
            {interimFor("esperado")}
            <div className="tk-row">{micFor("esperado", "Dictar")}</div>
            <div className="tk-field"><span>Que incluya en su respuesta</span>
              <div className="tk-checks">
                {PEDIR.map((p) => (
                  <label key={p.id} className="check"><input type="checkbox" checked={t.pedir.includes(p.id)} onChange={(e) => { pedirTocado.current = true; set("pedir", e.target.checked ? [...t.pedir, p.id] : t.pedir.filter((x) => x !== p.id)); }} /> {p.label}</label>
                ))}
              </div>
              <small className="muted">Las marcamos según el caso; ajústalas si hace falta.</small>
            </div>
            <label className="tk-field"><span>¿Para cuándo lo necesitas? <em>(opcional)</em></span>
              <input className="f" value={t.tiempoRespuesta} onChange={(e) => set("tiempoRespuesta", e.target.value)} placeholder="Ej.: antes del jueves a las 12 m. por el cierre de nómina" /></label>
          </section>

          {/* 5. Contacto y evidencia */}
          <section className="card tk-step">
            <h3><span className="tk-n">5</span> Contacto y evidencia</h3>
            <div className="tk-two">
              <label className="tk-field"><span>Contacto del cliente <em>(opcional)</em></span>
                <input className="f" value={t.contactoNombre} onChange={(e) => set("contactoNombre", e.target.value)} placeholder="Nombre y cargo" /></label>
              <label className="tk-field"><span>Correo o teléfono del contacto</span>
                <input className="f" value={t.contactoDato} onChange={(e) => set("contactoDato", e.target.value)} placeholder="nombre@cliente.com · 300 000 0000" /></label>
            </div>
            <label className="tk-field"><span>Asunto del correo <em>(opcional)</em></span>
              <input className="f" maxLength={90} value={t.resumen} onChange={(e) => set("resumen", e.target.value)} placeholder="Ej.: Sede Norte no puede marcar desde la app" /></label>
            <div className="tk-field"><span>Evidencia <em>(capturas, videos o documentos)</em></span>
              <div className={`tk-drop ${drag ? "on" : ""}`} role="button" tabIndex={0}
                onClick={() => fileInput.current?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
                <b>Arrastra archivos aquí o toca para elegirlos</b>
                <small>También puedes pegar una captura con Ctrl + V. Máximo 20 MB en total.</small>
                <input ref={fileInput} type="file" multiple hidden accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
              </div>
              {files.length > 0 && (
                <ul className="tk-files">
                  {files.map((a) => (
                    <li key={a.id}>
                      {a.url ? <img src={a.url} alt="" /> : <span className="tk-fileico">{(a.file.name.split(".").pop() ?? "").slice(0, 4).toUpperCase()}</span>}
                      <span className="tk-fname">{a.file.name}<small>{fmtSize(a.file.size)}</small></span>
                      <button type="button" aria-label={`Quitar ${a.file.name}`} onClick={() => removeFile(a.id)}><X /></button>
                    </li>
                  ))}
                </ul>
              )}
              {files.length > 0 && <small className="muted">{files.length} archivo{files.length > 1 ? "s" : ""} · {fmtSize(totalSize)} de 20 MB</small>}
              {fileErr && <small className="tk-err">{fileErr}</small>}
              {!files.length && <label className="check"><input type="checkbox" checked={t.evidencia} onChange={(e) => set("evidencia", e.target.checked)} /> Adjuntaré la evidencia directamente en Outlook</label>}
            </div>
          </section>

          {/* 4. Copias */}
          <section className="card tk-step">
            <h3><span className="tk-n">6</span> ¿A quién copiamos?</h3>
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
            {nitBusca.estado === "ok" && (nitBusca.cuenta?.contactos ?? []).filter((x) => !cc.includes(x.correo)).length > 0 && (
              <div className="tk-recent"><small className="muted">Contactos de {nitBusca.cuenta?.name} en Zoho CRM:</small>
                {(nitBusca.cuenta?.contactos ?? []).filter((x) => !cc.includes(x.correo)).slice(0, 12).map((x) => <button key={x.correo} type="button" className="tk-chip sm" title={x.correo} onClick={() => setCc((c) => [...c, x.correo])}>+ {x.nombre || x.correo}</button>)}
              </div>
            )}
            <small className="muted" style={{ display: "block", margin: "2px 0 8px" }}>Los contactos de Outlook se podrán traer aquí cuando Microsoft 365 quede conectado a la app.</small>
            {kamEmail
              ? <label className="check"><input type="checkbox" checked={copiarme} onChange={(e) => setCopiarme(e.target.checked)} /> Copiar al KAM asignado: {nitBusca.cuenta?.kam} ({kamEmail})</label>
              : <small className="muted">{nitBusca.estado === "ok" ? (nitBusca.cuenta?.kam ? `No encontramos el correo del KAM ${nitBusca.cuenta.kam} en Zoho CRM: agrégalo en CC si quieres copiarlo.` : "Esta cuenta no tiene KAM asignado en Zoho CRM.") : "Al buscar el NIT (paso 2) copiamos al KAM asignado a la cuenta."}</small>}
          </section>
        </div>

        {/* Vista previa y envío */}
        <aside className="tk-side">
          {sp && (
            <div className={`card tk-next ${t.riesgo === "Riesgo de cancelación" ? "risk" : t.riesgo === "Cliente inconforme" ? "warn" : ""}`}>
              <h4>{sp.titulo}</h4>
              <ul>{sp.acciones.map((a) => <li key={a}>{a}</li>)}</ul>
              <details>
                <summary>Mensaje para el cliente <small className="muted">(WhatsApp o correo)</small></summary>
                <pre className="tk-body tk-msg">{sp.mensaje}</pre>
                <button className="btn btn-secondary btn-sm" onClick={async () => show((await copy(sp.mensaje)) ? "Mensaje para el cliente copiado." : "No se pudo copiar.")}>Copiar mensaje</button>
              </details>
            </div>
          )}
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
              {files.length > 0 ? (
                <>
                  <button className="btn btn-primary" disabled={importantes.length > 0} onClick={descargarEml}><Send /> Abrir en Outlook con adjuntos</button>
                  <small className="muted">Se descarga un borrador (.eml). Ábrelo y aparece en Outlook de escritorio con los {files.length} adjunto{files.length > 1 ? "s" : ""}, el asunto y las copias, listo para enviar.</small>
                  <div className="tk-actions-2">
                    <button className="btn btn-secondary btn-sm" disabled={importantes.length > 0} onClick={() => openOutlook("web")}>Outlook web (adjuntar a mano)</button>
                    <button className="btn btn-secondary btn-sm" onClick={async () => show((await copy(subject)) ? "Asunto copiado." : "No se pudo copiar.")}>Copiar asunto</button>
                    <button className="btn btn-secondary btn-sm" onClick={async () => { if (await copy(`Para: ${SOPORTE}${ccFinal.length ? `\nCC: ${ccFinal.join("; ")}` : ""}\nAsunto: ${subject}\n\n${body}`)) { registrar("Correo copiado"); show("Correo copiado. Pégalo en Outlook y adjunta los archivos."); } else show("No se pudo copiar."); }}>Copiar todo</button>
                  </div>
                </>
              ) : (
                <>
                  <button className="btn btn-primary" disabled={importantes.length > 0} onClick={() => openOutlook("web")}><Send /> Abrir en Outlook</button>
                  <div className="tk-actions-2">
                    <button className="btn btn-secondary btn-sm" disabled={importantes.length > 0} onClick={() => openOutlook("desktop")}>Outlook de escritorio</button>
                    <button className="btn btn-secondary btn-sm" onClick={async () => show((await copy(subject)) ? "Asunto copiado." : "No se pudo copiar.")}>Copiar asunto</button>
                    <button className="btn btn-secondary btn-sm" onClick={async () => { if (await copy(`Para: ${SOPORTE}${ccFinal.length ? `\nCC: ${ccFinal.join("; ")}` : ""}\nAsunto: ${subject}\n\n${body}`)) { registrar("Correo copiado"); show("Correo copiado. Pégalo en Outlook."); } else show("No se pudo copiar."); }}>Copiar todo</button>
                  </div>
                  {t.evidencia && <small className="tk-tip">📎 Recuerda adjuntar la evidencia en Outlook antes de enviar.</small>}
                </>
              )}
              {importantes.length > 0 && <small className="muted">Completa los datos clave para abrirlo en Outlook. Igual puedes copiar el texto.</small>}
              <button className="btn btn-ghost btn-sm" disabled={saving || !t.relato.trim()} onClick={() => registrar(ticketId ? "Borrador actualizado" : "Guardado como borrador", true)}>{saving ? "Guardando…" : ticketId ? "Guardar cambios del borrador" : "Guardar como borrador"}</button>
              {savedAt && <small className="muted">Respaldo guardado · {new Date(savedAt).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · <a href="/tickets/borradores">Ver borradores</a></small>}
              {flash && <div className="notice ok" role="status">{flash}</div>}
            </div>
          </div>

        </aside>
      </div>
    </>
  );
}
