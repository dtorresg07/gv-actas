"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AccountPicker, type Account } from "./AccountPicker";
import { connectZoho, useConnections } from "./useConnections";

const TIPOS = ["Acta de reunión", "Acta de seguimiento", "Acta de capacitación", "Acta de implementación", "Acta de kickoff"];
type Persona = { nombre: string; rol: string; email: string };
type ContactoCrm = { crmId: string; name: string; email: string; phone: string; cargo: string };
type Compromiso = { compromiso: string; responsable: string; responsableEmail: string; fecha: string };
type UsuarioGV = { nombre: string; email: string; rol: string };

const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const vacioP = (): Persona => ({ nombre: "", rol: "", email: "" });
const vacioC = (): Compromiso => ({ compromiso: "", responsable: "", responsableEmail: "", fecha: "" });

// ---------- Dictado por voz (navegador) ----------
type Rec = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
function nuevoRec(): Rec | null {
  if (typeof window === "undefined") return null;
  const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  const C = W.SpeechRecognition ?? W.webkitSpeechRecognition;
  return C ? new C() : null;
}
const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
/** Coincide si el nombre dicho está contenido en el nombre completo (o al revés), ignorando tildes. */
const mismaPersona = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || (x.length >= 4 && y.includes(x)) || (y.length >= 4 && x.includes(y))); };

/** Acta manual para reuniones presenciales (sin grabación en Samu). */
export function ActaManual({ user }: { user: { name: string; email: string } }) {
  const router = useRouter();
  const conn = useConnections();
  const [tipo, setTipo] = useState(TIPOS[0]);
  const [modalidad, setModalidad] = useState<"Presencial" | "Híbrida">("Presencial");
  const [cuenta, setCuenta] = useState<Account | null>(null);
  const [clienteLibre, setClienteLibre] = useState("");
  const [contactos, setContactos] = useState<ContactoCrm[] | null>(null);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState<Persona[]>([]);
  const [fecha, setFecha] = useState(hoy());
  const [hIni, setHIni] = useState("");
  const [hFin, setHFin] = useState("");
  const [pais, setPais] = useState("Colombia");
  const [direccion, setDireccion] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [gv, setGv] = useState<Persona[]>([{ nombre: user.name, rol: "Customer Success", email: user.email }]);
  const [usuarios, setUsuarios] = useState<UsuarioGV[]>([]);
  const [buscaGv, setBuscaGv] = useState("");
  const [objetivo, setObjetivo] = useState("");
  const [temas, setTemas] = useState<string[]>([""]);
  const [decisiones, setDecisiones] = useState<string[]>([]);
  const [compromisos, setCompromisos] = useState<Compromiso[]>([vacioC()]);
  const [proxima, setProxima] = useState("");
  const [pasos, setPasos] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  // Relato libre (escrito o dictado) para que la IA arme el acta
  const [relato, setRelato] = useState("");
  const [escuchando, setEscuchando] = useState(false);
  const [parcial, setParcial] = useState("");
  const [micOk, setMicOk] = useState(true);
  const [ia, setIa] = useState<boolean | null>(null);
  const [armando, setArmando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string; faltan?: string[] } | null>(null);
  const rec = useRef<Rec | null>(null);
  useEffect(() => { setMicOk(!!nuevoRec()); fetch("/api/actas/manual/redactar").then((r) => (r.ok ? r.json() : { ia: false })).then((d) => setIa(!!d.ia)).catch(() => setIa(false)); }, []);

  function dictar() {
    if (escuchando) { rec.current?.stop(); return; }
    const r = nuevoRec(); if (!r) { setMicOk(false); return; }
    r.lang = "es-CO"; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let tmp = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i];
        if (x.isFinal) { const t = x[0].transcript.trim(); setRelato((v) => (v ? v.replace(/\s*$/, "") + (/[.!?]$/.test(v.trim()) ? " " : ". ") : "") + t.charAt(0).toUpperCase() + t.slice(1)); }
        else tmp += x[0].transcript;
      }
      setParcial(tmp);
    };
    r.onerror = (e) => setAviso({ ok: false, texto: e.error === "not-allowed" ? "Permite el uso del micrófono en el navegador para dictar." : e.error === "no-speech" ? "No escuchamos nada. Intenta de nuevo." : "El dictado se detuvo. Puedes seguir dictando o escribir." });
    r.onend = () => { setEscuchando(false); setParcial(""); rec.current = null; };
    rec.current = r; setAviso(null); setEscuchando(true);
    try { r.start(); } catch { setEscuchando(false); }
  }

  /** La IA ordena el relato y llena el formulario; la persona revisa antes de crear el acta. */
  async function armar() {
    rec.current?.stop();
    if (relato.trim().length < 20) { setAviso({ ok: false, texto: "Cuéntanos un poco más de la reunión para poder armar el acta." }); return; }
    setArmando(true); setAviso(null);
    try {
      const r = await fetch("/api/actas/manual/redactar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        relato, cliente: cliente || undefined, contactos: (contactos ?? []).map((c) => c.name), equipo: usuarios.map((u) => u.nombre),
      }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No pudimos armar el acta con IA.");
      aplicar(d.campos ?? {});
    } catch (e) { setAviso({ ok: false, texto: (e as Error).message }); }
    finally { setArmando(false); }
  }

  function aplicar(c: Record<string, unknown>) {
    const txt = (k: string) => (typeof c[k] === "string" ? (c[k] as string).trim() : "");
    const lista = (k: string) => (Array.isArray(c[k]) ? (c[k] as unknown[]) : []);
    const fechaOk = (x: string) => /^\d{4}-\d{2}-\d{2}$/.test(x);
    const horaOk = (x: string) => /^\d{2}:\d{2}$/.test(x);
    if (TIPOS.includes(txt("tipo"))) setTipo(txt("tipo"));
    if (txt("objetivo")) setObjetivo(txt("objetivo"));
    if (fechaOk(txt("fecha"))) setFecha(txt("fecha"));
    if (horaOk(txt("horaInicio"))) setHIni(txt("horaInicio"));
    if (horaOk(txt("horaFin"))) setHFin(txt("horaFin"));
    if (txt("lugar")) setDireccion(txt("lugar"));
    if (txt("ciudad")) setCiudad(txt("ciudad"));
    const temasIa = lista("temas").filter((t): t is string => typeof t === "string" && !!t.trim());
    if (temasIa.length) setTemas(temasIa);
    setDecisiones(lista("decisiones").filter((t): t is string => typeof t === "string" && !!t.trim()));
    // Participantes del cliente: los que están en el CRM se marcan; los demás quedan como adicionales.
    const pc = lista("asistentesCliente") as { nombre?: string; rol?: string }[];
    const marcados = new Set(elegidos); const nuevos: Persona[] = [];
    for (const p of pc) {
      if (!p?.nombre?.trim()) continue;
      const c2 = (contactos ?? []).find((x) => mismaPersona(x.name, p.nombre!));
      if (c2) marcados.add(c2.crmId);
      else if (!extra.some((x) => mismaPersona(x.nombre, p.nombre!))) nuevos.push({ nombre: p.nombre.trim(), rol: (p.rol ?? "").trim(), email: "" });
    }
    setElegidos(marcados); if (nuevos.length) setExtra((x) => [...x.filter((y) => y.nombre.trim()), ...nuevos]);
    // Equipo GeoVictoria: se completa con su correo si está entre los usuarios de Zoho.
    const pg = lista("asistentesGV") as { nombre?: string; rol?: string }[];
    const masGv: Persona[] = [];
    for (const p of pg) {
      if (!p?.nombre?.trim() || gv.some((g) => mismaPersona(g.nombre, p.nombre!)) || masGv.some((g) => mismaPersona(g.nombre, p.nombre!))) continue;
      const u = usuarios.find((x) => mismaPersona(x.nombre, p.nombre!));
      masGv.push(u ? { nombre: u.nombre, rol: p.rol || u.rol, email: u.email } : { nombre: p.nombre.trim(), rol: (p.rol ?? "").trim(), email: "" });
    }
    if (masGv.length) setGv((x) => [...x, ...masGv]);
    const comp = (lista("compromisos") as { compromiso?: string; responsable?: string; fecha?: string }[]).filter((x) => x?.compromiso?.trim()).map((x) => {
      const resp = (x.responsable ?? "").trim() || "Por definir";
      const quien = [...gv, ...masGv, ...asistentesCliente].find((p) => mismaPersona(p.nombre, resp));
      return { compromiso: x.compromiso!.trim(), responsable: quien?.nombre ?? resp, responsableEmail: quien?.email ?? "", fecha: fechaOk(x.fecha ?? "") ? x.fecha! : "" };
    });
    if (comp.length) setCompromisos(comp);
    if (txt("proximosPasos")) setPasos(txt("proximosPasos"));
    if (fechaOk(txt("proximaReunion"))) setProxima(txt("proximaReunion"));
    const faltan = lista("faltantes").filter((t): t is string => typeof t === "string" && !!t.trim());
    if (!direccion.trim() && !txt("lugar")) faltan.unshift("La dirección o sede de la reunión");
    if (!cuenta && !clienteLibre.trim()) faltan.unshift("El cliente");
    setAviso({ ok: true, texto: `Listo: armé el acta con lo que contaste (${temasIa.length} tema${temasIa.length === 1 ? "" : "s"}, ${comp.length} compromiso${comp.length === 1 ? "" : "s"}). Revisa los campos de abajo, ajusta lo que haga falta y pulsa Crear acta.`, faltan: faltan.slice(0, 6) });
  }

  useEffect(() => { fetch("/api/zoho/usuarios").then((r) => (r.ok ? r.json() : { usuarios: [] })).then((d) => setUsuarios(d.usuarios ?? [])).catch(() => {}); }, [conn.zoho]);
  useEffect(() => {
    setContactos(null); setElegidos(new Set());
    if (!cuenta) return;
    fetch(`/api/zoho/contactos?cuenta=${cuenta.id}`).then((r) => (r.ok ? r.json() : { contactos: [] })).then((d) => setContactos(d.contactos ?? [])).catch(() => setContactos([]));
  }, [cuenta]);

  const asistentesCliente: Persona[] = useMemo(() => [
    ...(contactos ?? []).filter((c) => elegidos.has(c.crmId)).map((c) => ({ nombre: c.name, rol: c.cargo, email: c.email })),
    ...extra.filter((p) => p.nombre.trim()),
  ], [contactos, elegidos, extra]);
  const todos = [...gv.filter((p) => p.nombre.trim()), ...asistentesCliente];
  const cliente = cuenta?.name ?? clienteLibre.trim();
  const zohoOff = conn.zoho === false && conn.zohoMode === "user";

  const toggle = (id: string) => setElegidos((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const upd = <T,>(arr: T[], set: (x: T[]) => void, i: number, v: Partial<T>) => set(arr.map((x, k) => (k === i ? { ...x, ...v } : x)));
  const sugeridosGv = buscaGv.trim().length >= 2 ? usuarios.filter((u) => `${u.nombre} ${u.email}`.toLowerCase().includes(buscaGv.toLowerCase()) && !gv.some((g) => g.email === u.email)).slice(0, 6) : [];

  async function crear(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    if (!cliente) return setErr("Elige el cliente.");
    if (!direccion.trim()) return setErr("Escribe la dirección o sede de la reunión.");
    if (!gv.some((p) => p.nombre.trim())) return setErr("Agrega al menos una persona de GeoVictoria.");
    if (!temas.some((t) => t.trim())) return setErr("Escribe al menos un tema visto.");
    const malos = compromisos.filter((c) => c.compromiso.trim() && !c.responsable.trim());
    if (malos.length) return setErr("Cada compromiso necesita un responsable.");
    setEnviando(true);
    try {
      const r = await fetch("/api/actas/manual", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo, modalidad, cuenta: cuenta ? { id: cuenta.id, name: cuenta.name } : null, cliente, pais, fecha, horaInicio: hIni, horaFin: hFin,
          lugar: [direccion.trim(), ciudad.trim()].filter(Boolean).join(", "), objetivo,
          asistentesCliente, asistentesGV: gv.filter((p) => p.nombre.trim()),
          temas: temas.map((t) => t.trim()).filter(Boolean), decisiones: decisiones.map((t) => t.trim()).filter(Boolean),
          compromisos: compromisos.filter((c) => c.compromiso.trim()), proximaReunion: proxima, proximosPasos: pasos,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "No pudimos crear el acta.");
      router.push(`/acta/${d.meetingId}`);
    } catch (e) { setErr((e as Error).message); setEnviando(false); }
  }

  return (
    <form onSubmit={crear} className="am">
      <div className="page-head">
        <div>
          <div className="eyebrow">Generador de actas</div>
          <h1>Acta manual de reunión presencial</h1>
          <p>Para reuniones sin grabación. Cuenta o dicta lo que pasó y la IA arma el acta con el formato de GeoVictoria; también puedes llenar el formulario a mano. Después puedes editarla, descargarla y registrarla en Zoho CRM como cualquier otra.</p>
        </div>
        <Link className="btn btn-secondary btn-sm" href="/">Volver a mis reuniones</Link>
      </div>
      <section className="card am-sec am-ia">
        <h2><span>✦</span>Cuéntanos qué pasó en la reunión</h2>
        <p className="muted" style={{ margin: "0 0 10px" }}>Escribe o dicta con tus palabras: con quién te reuniste, dónde, qué se habló, qué se decidió y quién quedó con qué tarea. La IA arma el acta y llena el formulario; tú solo revisas.</p>
        <textarea className="am-relato" rows={7} value={relato + (parcial ? (relato ? " " : "") + parcial : "")} onChange={(e) => { if (!escuchando) setRelato(e.target.value); }} readOnly={escuchando}
          placeholder="Ej.: Hoy a las 9 estuve en la oficina de Bond Energy en la calle 93 con Paul Orjuela, gerente de TI, y Soledad de nómina. Fui con Juan, el KAM. Revisamos la configuración de turnos de diciembre y quedamos en usar la plantilla de turnos rotativos. Paul envía la planilla el viernes y yo la cargo el lunes. Nos volvemos a ver el 15 de enero." aria-label="Relato de la reunión" />
        <div className="am-ia-bar">
          {micOk ? (
            <button type="button" className={`tk-mic ${escuchando ? "on" : ""}`} onClick={dictar} aria-pressed={escuchando}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" /></svg>
              <span>{escuchando ? "Escuchando… toca para parar" : "Dictar con el micrófono"}</span>
            </button>
          ) : <span className="muted">Tu navegador no permite dictar: usa Chrome o Edge, o escribe el relato.</span>}
          {relato && !escuchando && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRelato("")}>Borrar</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn-primary" onClick={armar} disabled={armando || ia === false || relato.trim().length < 20}>{armando ? "Armando el acta…" : "✨ Armar el acta con IA"}</button>
        </div>
        {ia === false && <div className="notice warn" style={{ marginTop: 10 }}>La redacción con IA no está activada en la app. Puedes llenar el formulario a mano.</div>}
        {aviso && (
          <div className={`notice ${aviso.ok ? "ok" : "err"}`} role="status" style={{ marginTop: 10 }}>
            {aviso.texto}
            {aviso.faltan && aviso.faltan.length > 0 && <><br /><b>Revisa o completa:</b><ul>{aviso.faltan.map((f, i) => <li key={i}>{f}</li>)}</ul></>}
          </div>
        )}
        <p className="am-tip">Consejo: elige primero el cliente abajo; así la IA reconoce a sus contactos del CRM por su nombre.</p>
      </section>

      {zohoOff && <div className="notice ud-notice"><span>Conecta tu Zoho CRM para buscar el cliente y sus contactos.</span><button type="button" className="btn btn-blue btn-sm" onClick={connectZoho}>Conectar Zoho</button></div>}

      <section className="card am-sec">
        <h2><span>1</span>Reunión</h2>
        <div className="am-grid">
          <label className="am-f">Tipo de acta<select value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="am-f">Modalidad<select value={modalidad} onChange={(e) => setModalidad(e.target.value as "Presencial")}><option>Presencial</option><option>Híbrida</option></select></label>
          <label className="am-f">Fecha de la reunión *<input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
          <label className="am-f">Hora de inicio<input type="time" value={hIni} onChange={(e) => setHIni(e.target.value)} /></label>
          <label className="am-f">Hora de fin<input type="time" value={hFin} onChange={(e) => setHFin(e.target.value)} /></label>
          <label className="am-f">País<input value={pais} onChange={(e) => setPais(e.target.value)} /></label>
          <label className="am-f am-wide">Dirección o sede *<input required value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="Ej. Cra. 7 # 71-21, oficina 1201 · Sede principal" /></label>
          <label className="am-f">Ciudad<input value={ciudad} onChange={(e) => setCiudad(e.target.value)} placeholder="Ej. Bogotá" /></label>
          <label className="am-f am-full">Objetivo de la sesión<textarea rows={2} value={objetivo} onChange={(e) => setObjetivo(e.target.value)} placeholder="Para qué nos reunimos (recomendado)" /></label>
        </div>
      </section>

      <section className="card am-sec">
        <h2><span>2</span>Cliente y participantes</h2>
        <div className="am-f am-full">Cliente (cuenta de Zoho CRM) *
          <AccountPicker initial="" value={cuenta} onChange={setCuenta} />
          {!cuenta && <input className="am-alt" value={clienteLibre} onChange={(e) => setClienteLibre(e.target.value)} placeholder="Si no está en el CRM, escribe el nombre del cliente" aria-label="Cliente sin cuenta en el CRM" />}
        </div>
        {cuenta && (
          <div className="am-block">
            <div className="am-lbl">Contactos del cliente en Zoho CRM</div>
            {contactos === null ? <span className="muted">Buscando contactos…</span>
              : contactos.length ? <div className="am-chips">{contactos.map((c) => (
                <label key={c.crmId} className={`am-chip${elegidos.has(c.crmId) ? " on" : ""}`}><input type="checkbox" checked={elegidos.has(c.crmId)} onChange={() => toggle(c.crmId)} />
                  <span><b>{c.name}</b>{(c.cargo || c.email) && <small>{[c.cargo, c.email].filter(Boolean).join(" · ")}</small>}</span></label>
              ))}</div> : <span className="muted">Esta cuenta no tiene contactos en el CRM. Agrégalos abajo.</span>}
          </div>
        )}
        <div className="am-block">
          <div className="am-lbl">Participantes adicionales del cliente</div>
          {extra.map((p, i) => (
            <div className="am-row" key={i}>
              <input placeholder="Nombre" value={p.nombre} onChange={(e) => upd(extra, setExtra, i, { nombre: e.target.value })} aria-label="Nombre del participante" />
              <input placeholder="Cargo" value={p.rol} onChange={(e) => upd(extra, setExtra, i, { rol: e.target.value })} aria-label="Cargo" />
              <input placeholder="Correo (opcional)" type="email" value={p.email} onChange={(e) => upd(extra, setExtra, i, { email: e.target.value })} aria-label="Correo" />
              <button type="button" className="am-x" onClick={() => setExtra(extra.filter((_, k) => k !== i))} aria-label="Quitar">×</button>
            </div>
          ))}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setExtra([...extra, vacioP()])}>+ Agregar participante</button>
        </div>
        <div className="am-block">
          <div className="am-lbl">Asistentes de GeoVictoria *</div>
          {gv.map((p, i) => (
            <div className="am-row" key={i}>
              <input placeholder="Nombre" value={p.nombre} onChange={(e) => upd(gv, setGv, i, { nombre: e.target.value })} aria-label="Nombre" />
              <input placeholder="Rol (CSS, KAM, Soporte…)" value={p.rol} onChange={(e) => upd(gv, setGv, i, { rol: e.target.value })} aria-label="Rol" />
              <input placeholder="Correo" type="email" value={p.email} onChange={(e) => upd(gv, setGv, i, { email: e.target.value })} aria-label="Correo" />
              <button type="button" className="am-x" onClick={() => setGv(gv.filter((_, k) => k !== i))} aria-label="Quitar">×</button>
            </div>
          ))}
          <div className="am-gvadd">
            <input value={buscaGv} onChange={(e) => setBuscaGv(e.target.value)} placeholder={usuarios.length ? "Busca a alguien de GeoVictoria para agregarlo" : "Escribe un nombre y pulsa Agregar"} aria-label="Buscar persona de GeoVictoria" />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { if (buscaGv.trim()) { setGv([...gv, { nombre: buscaGv.trim(), rol: "", email: "" }]); setBuscaGv(""); } }}>Agregar</button>
            {sugeridosGv.length > 0 && <ul className="am-sug">{sugeridosGv.map((u) => (
              <li key={u.email}><button type="button" onClick={() => { setGv([...gv, { nombre: u.nombre, rol: u.rol, email: u.email }]); setBuscaGv(""); }}><b>{u.nombre}</b> <small>{u.email}{u.rol ? ` · ${u.rol}` : ""}</small></button></li>
            ))}</ul>}
          </div>
        </div>
      </section>

      <section className="card am-sec">
        <h2><span>3</span>Lo que se habló</h2>
        <div className="am-lbl">Temas vistos *</div>
        {temas.map((t, i) => (
          <div className="am-row one" key={i}>
            <textarea rows={2} value={t} onChange={(e) => setTemas(temas.map((x, k) => (k === i ? e.target.value : x)))} placeholder={`Tema ${i + 1}`} aria-label={`Tema ${i + 1}`} />
            {temas.length > 1 && <button type="button" className="am-x" onClick={() => setTemas(temas.filter((_, k) => k !== i))} aria-label="Quitar">×</button>}
          </div>
        ))}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTemas([...temas, ""])}>+ Agregar tema</button>

        <div className="am-lbl" style={{ marginTop: 18 }}>Acuerdos y decisiones <small>(recomendado: lo que quedó definido en la reunión)</small></div>
        {decisiones.map((t, i) => (
          <div className="am-row one" key={i}>
            <textarea rows={2} value={t} onChange={(e) => setDecisiones(decisiones.map((x, k) => (k === i ? e.target.value : x)))} placeholder={`Acuerdo ${i + 1}`} aria-label={`Acuerdo ${i + 1}`} />
            <button type="button" className="am-x" onClick={() => setDecisiones(decisiones.filter((_, k) => k !== i))} aria-label="Quitar">×</button>
          </div>
        ))}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDecisiones([...decisiones, ""])}>+ Agregar acuerdo</button>
      </section>

      <section className="card am-sec">
        <h2><span>4</span>Compromisos y próximos pasos</h2>
        <datalist id="am-personas">{todos.map((p, i) => <option key={i} value={p.nombre} />)}<option value={cliente ? `${cliente} + GeoVictoria` : "GeoVictoria"} /></datalist>
        {compromisos.map((c, i) => (
          <div className="am-row comp" key={i}>
            <input placeholder="Compromiso" value={c.compromiso} onChange={(e) => upd(compromisos, setCompromisos, i, { compromiso: e.target.value })} aria-label="Compromiso" />
            <input placeholder="Responsable" list="am-personas" value={c.responsable} onChange={(e) => { const v = e.target.value; const p = todos.find((x) => x.nombre === v); upd(compromisos, setCompromisos, i, { responsable: v, responsableEmail: p?.email ?? "" }); }} aria-label="Responsable" />
            <input type="date" value={c.fecha} onChange={(e) => upd(compromisos, setCompromisos, i, { fecha: e.target.value })} aria-label="Fecha límite" />
            <button type="button" className="am-x" onClick={() => setCompromisos(compromisos.filter((_, k) => k !== i))} aria-label="Quitar">×</button>
          </div>
        ))}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCompromisos([...compromisos, vacioC()])}>+ Agregar compromiso</button>
        <div className="am-grid" style={{ marginTop: 18 }}>
          <label className="am-f am-wide">Próximos pasos<input value={pasos} onChange={(e) => setPasos(e.target.value)} placeholder="Ej. Validar la configuración de turnos con nómina" /></label>
          <label className="am-f">Fecha de la próxima reunión<input type="date" value={proxima} onChange={(e) => setProxima(e.target.value)} /></label>
        </div>
      </section>

      {err && <div className="notice err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
      <div className="am-actions">
        <Link className="btn btn-secondary" href="/">Cancelar</Link>
        <button className="btn btn-primary" disabled={enviando}>{enviando ? "Creando el acta…" : "Crear acta"}</button>
      </div>
    </form>
  );
}
