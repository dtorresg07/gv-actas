"use client";
import { useEffect, useMemo, useState } from "react";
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
          <p>Para reuniones sin grabación. Llena lo que se habló y la app arma el acta con el formato de GeoVictoria; después puedes editarla, descargarla y registrarla en Zoho CRM como cualquier otra.</p>
        </div>
        <Link className="btn btn-secondary btn-sm" href="/">Volver a mis reuniones</Link>
      </div>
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
