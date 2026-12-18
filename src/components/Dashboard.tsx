"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MeetingSummary } from "@/lib/types";
import { localIds } from "./localActas";
import { Robot } from "./RobotPersonal";
import { MeetingStats, weekStart } from "./MeetingStats";
import { Calendar, Clock } from "./Icons";
import { connectZoho, useConnections } from "./useConnections";
import { Pendientes } from "./Pendientes";

const POLL_MS = 5 * 60_000;

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Pines decorativos derivados del isotipo (único acento geométrico permitido por la marca). */
function Pins() {
  return (
    <svg className="pins" viewBox="0 0 180 120" aria-hidden="true">
      <g fill="none" strokeWidth="2">
        <circle cx="140" cy="40" r="34" stroke="#ffbb00" opacity=".35"><animate attributeName="r" values="34;38;34" dur="6s" repeatCount="indefinite" /></circle>
        <circle cx="96" cy="78" r="16" stroke="#00aff2" opacity=".35"><animate attributeName="cy" values="78;72;78" dur="5s" repeatCount="indefinite" /></circle>
        <circle cx="160" cy="96" r="8" fill="#ffbb00" stroke="none" opacity=".5"><animate attributeName="cy" values="96;90;96" dur="4s" repeatCount="indefinite" /></circle>
      </g>
    </svg>
  );
}

export function Dashboard() {
  const conn = useConnections();
  const [meetings, setMeetings] = useState<MeetingSummary[] | null>(null);
  const [demo, setDemo] = useState(false);
  const [syncedAt, setSyncedAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [onlyClients, setOnlyClients] = useState(true);
  const [needsSamu, setNeedsSamu] = useState(false);
  const [mode, setMode] = useState<string>("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [link, setLink] = useState("");
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const router = useRouter();

  // Mensaje al volver de Samu (?samu=...)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("samu");
    if (!q) return;
    const texts: Record<string, { ok: boolean; text: string }> = {
      conectado: { ok: true, text: "Listo, tu cuenta de Samu quedó conectada." },
      cancelado: { ok: false, text: "Cancelaste la conexión con Samu. Puedes intentarlo cuando quieras." },
      vencido: { ok: false, text: "La conexión tardó demasiado. Vuelve a tocar “Conectar mi Samu”." },
      "no-configurado": { ok: false, text: "La conexión con Samu aún no está configurada en el servidor. Avisa a quien administra la herramienta." },
    };
    setNotice(texts[q] ?? { ok: false, text: "No pudimos conectar tu cuenta de Samu. Intenta de nuevo en un minuto." });
    window.history.replaceState(null, "", "/");
  }, []);

  const load = useCallback(async (fresh = false) => {
    try {
      const res = await fetch(`/api/meetings${fresh ? "?fresh=1" : ""}`, { cache: "no-store" });
      if (res.status === 401) return void (window.location.href = "/login");
      const data = await res.json();
      if (res.status === 409 && data.code === "samu_not_connected") { setNeedsSamu(true); setMeetings([]); setError(null); return; }
      if (!res.ok) throw new Error(data.error);
      setNeedsSamu(false); setMode(data.mode ?? "");
      // La primera tanda se renueva; las tandas extra ya cargadas se conservan.
      setMeetings((prev) => {
        const first: MeetingSummary[] = data.meetings;
        const extra = (prev ?? []).filter((m) => !first.some((f) => f.id === m.id) && new Date(m.date) < new Date(first[first.length - 1]?.date ?? 0));
        return [...first, ...extra];
      });
      setNextOffset((n) => (n !== null && n > (data.nextOffset ?? 0) ? n : data.nextOffset ?? null)); setTotal(data.total ?? null); setDays(data.days ?? null);
      setDemo(data.demo); setSyncedAt(data.syncedAt); setError(null);
    } catch (e) {
      setError((e as Error).message || "No pudimos conectar con Samu.ai. Reintentamos en un minuto.");
      setMeetings((m) => m ?? []);
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  // El indicador necesita desde el lunes de la semana pasada: se traen más tandas solas si faltan (máx. 5).
  const autoLoads = useRef(0);
  const lastWeek = weekStart(new Date()); lastWeek.setDate(lastWeek.getDate() - 7);
  const oldest = (meetings ?? []).reduce((o, m) => Math.min(o, new Date(m.date).getTime() || o), Infinity);
  const statsComplete = nextOffset === null || oldest < lastWeek.getTime();
  useEffect(() => {
    if (!meetings?.length || statsComplete || loadingMore || autoLoads.current >= 5) return;
    autoLoads.current++;
    loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetings, statsComplete, loadingMore]);

  async function disconnect() {
    await fetch("/api/samu/disconnect", { method: "POST" }).catch(() => undefined);
    setNotice({ ok: true, text: "Desconectaste tu cuenta de Samu." });
    load();
  }

  if (needsSamu) {
    return (
      <>
        {notice && <div className={`notice ${notice.ok ? "ok" : "err"}`} role="status" style={{ marginBottom: 16 }}>{notice.text}</div>}
        <div className="card connect-card">
          <div className="ill"><img src="/brand/iso-white.svg" alt="" /></div>
          <h2>Conecta tu cuenta de Samu</h2>
          <p>Para generar actas necesitamos leer tus reuniones grabadas en Samu.ai. Te llevaremos a Samu para que inicies sesión y autorices el acceso. Solo verás las reuniones que tu cuenta de Samu ya te permite ver.</p>
          <a className="btn btn-primary btn-lg" href="/api/samu/connect">Conectar mi Samu</a>
          <p className="muted">Solo lectura: la herramienta no modifica nada en Samu. Puedes desconectarla cuando quieras.</p>
        </div>
      </>
    );
  }

  const q = query.trim().toLowerCase();
  async function loadMore() {
    if (nextOffset === null) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/meetings?offset=${nextOffset}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMeetings((prev) => [...(prev ?? []), ...(data.meetings as MeetingSummary[]).filter((m) => !(prev ?? []).some((p) => p.id === m.id))]);
      setNextOffset(data.nextOffset ?? null);
    } catch (e) {
      setError((e as Error).message || "No pudimos traer más reuniones. Intenta de nuevo.");
    } finally {
      setLoadingMore(false);
    }
  }

  function openLink(e: React.FormEvent) {
    e.preventDefault();
    const id = /\b([a-f0-9]{24})\b/i.exec(link)?.[1]?.toLowerCase();
    if (!id) { setLinkErr("Pega el enlace de la reunión en Samu, por ejemplo dashboard.samu.ai/meetings/…"); return; }
    setLinkErr(null);
    router.push(`/acta/${id}`);
  }

  const all = meetings ?? [];
  const list = all.filter((m) => (!onlyClients || !m.internal) && (!q || `${m.title} ${m.client} ${m.host ?? ""}`.toLowerCase().includes(q)));

  return (
    <>
      <div className="hero">
        <Pins />
        <div className="hero-main">
          <div className="hero-robot"><Robot size={104} /></div>
          <div>
            <div className="eyebrow">Tus reuniones</div>
            <h1>¿Qué acta preparamos hoy?</h1>
            <p>Elige una reunión y genera su acta en segundos.</p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {demo ? <span className="badge demo">Datos de demostración</span> : syncedAt && !error ? <span className="badge live">Sincronizado con Samu.ai</span> : null}
          {syncedAt && <span className="muted">Actualizado {new Date(syncedAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</span>}
          <Link className="btn btn-primary btn-sm" href="/acta/nueva">+ Acta manual (presencial)</Link>
          <button className="btn btn-secondary btn-sm" onClick={() => load(true)}>Actualizar</button>
          {mode === "user" && <button className="btn btn-secondary btn-sm" onClick={disconnect}>Desconectar Samu</button>}
        </div>
      </div>

      {meetings !== null && meetings.length > 0 && <MeetingStats meetings={meetings} complete={statsComplete} />}

      <Pendientes />

      <ActasManuales />

      {conn.zohoMode === "user" && conn.zoho === false && (
        <div className="setup-strip">
          <div className="dots">
            <span className={`dot ${conn.samu ? "on" : ""}`}>Samu.ai {conn.samu ? "conectado" : "sin conectar"}</span>
            <span className="dot">Zoho sin conectar</span>
          </div>
          <span className="muted">Conecta Zoho para crear tus compromisos en CSS Tareas.</span>
          <button className="btn btn-blue btn-sm" onClick={connectZoho}>Conectar Zoho</button>
        </div>
      )}

      <div className="filters">
        <input className="search" placeholder="Buscar por cliente, reunión o anfitrión" aria-label="Buscar reuniones" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="seg" role="group" aria-label="Filtrar reuniones">
          <button aria-pressed={onlyClients} onClick={() => setOnlyClients(true)}>Con clientes</button>
          <button aria-pressed={!onlyClients} onClick={() => setOnlyClients(false)}>Todas</button>
        </div>
      </div>

      {notice && <div className={`notice ${notice.ok ? "ok" : "err"}`} role="status" style={{ marginBottom: 16 }}>{notice.text}</div>}
      {error && <div className="notice err" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

      {!needsSamu && (
        <form className="card link-card" onSubmit={openLink}>
          <div>
            <h3>¿No aparece tu reunión?</h3>
            <p className="muted">Pega el enlace de la reunión en Samu y generamos el acta.</p>
          </div>
          <div className="link-row">
            <input className="search" value={link} onChange={(e) => { setLink(e.target.value); setLinkErr(null); }} placeholder="https://dashboard.samu.ai/meetings/…" aria-label="Enlace de la reunión en Samu" />
            <button className="btn btn-blue" type="submit" disabled={!link.trim()}>Generar acta</button>
          </div>
          {linkErr && <small style={{ color: "var(--err-fg)" }}>{linkErr}</small>}
        </form>
      )}

      {meetings === null ? (
        <div className="grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton" />)}</div>
      ) : list.length === 0 ? (
        <div className="card center">
          <h3>{q ? "Sin resultados para tu búsqueda" : onlyClients && all.length ? "No tienes reuniones con clientes en este periodo" : "Aún no tienes reuniones grabadas"}</h3>
          <p className="muted">{q ? "Prueba con otro nombre de cliente." : "Cuando Samu.ai grabe una reunión donde participes, aparecerá aquí sola."}</p>
          {onlyClients && !q && all.length > 0 && <button className="btn btn-secondary btn-sm" onClick={() => setOnlyClients(false)}>Ver también reuniones internas</button>}
        </div>
      ) : (
        <div className="grid">{list.map((m) => <MeetingCard key={m.id} m={m} />)}</div>
      )}

      {meetings !== null && !needsSamu && (
        <div className="more-row">
          <span className="muted">{all.length} reuniones cargadas{total ? ` de ${total}` : ""}{days ? ` · últimos ${days} días` : ""}</span>
          {nextOffset !== null && <button className="btn btn-secondary" onClick={loadMore} disabled={loadingMore}>{loadingMore ? "Cargando…" : "Cargar más reuniones"}</button>}
        </div>
      )}

    </>
  );
}

function MeetingCard({ m }: { m: MeetingSummary }) {
  // Acta guardada en la app o, mientras no haya base de datos, en este navegador.
  const [local, setLocal] = useState(false);
  useEffect(() => { setLocal(localIds().has(m.id)); }, [m.id]);
  const generada = m.generada || local;
  const shown = m.people.slice(0, 5);
  const extra = m.people.length - shown.length;
  return (
    <article className="card meeting">
      <div>
        <div className={`client ${m.internal ? "internal" : ""}`}>{m.internal ? "Reunión interna" : m.client}</div>
        <h3>{m.title}</h3>
      </div>
      <div className="meta">
        <span className="ic"><Calendar /> {fmt(m.date)}</span>
        {m.durationMin ? <span className="ic"><Clock /> {m.durationMin} min</span> : null}
      </div>
      <div>
        <div className="muted" style={{ marginBottom: 6 }}>Asistentes detectados</div>
        <div className="chips">
          {shown.map((p) => <span key={p.name} className={`chip ${p.gv ? "gv" : ""}`} title={p.email}>{p.name}</span>)}
          {extra > 0 && <span className="chip">+{extra}</span>}
          {m.people.length === 0 && (m.emails.length
            ? m.emails.slice(0, 4).map((e) => <span key={e} className="chip">{e}</span>)
            : <span className="muted">Sin asistentes detectados</span>)}
        </div>
      </div>
      {generada && <span className="badge-done">✓ Acta ya generada</span>}
      <div className="actions pair">
        {generada
          ? <Link href={`/acta/${m.id}?nueva=1`} className="btn btn-secondary">Generar de nuevo</Link>
          : <Link href={`/acta/${m.id}`} className="btn btn-blue">Generar acta</Link>}
        {generada
          ? <Link href={`/acta/${m.id}`} className="btn btn-primary">Ver acta generada</Link>
          : <span className="btn btn-secondary is-disabled" aria-disabled="true" title="Esta reunión aún no tiene un acta guardada. Genérala una vez y queda disponible aquí.">Ver acta generada</span>}
      </div>
    </article>
  );
}

type ActaManualItem = { id: string; titulo: string; cliente: string; fecha: string; lugar: string; compromisos: number; generadaPor: string; gestion: boolean };

/** Actas manuales (reuniones presenciales) a las que tienes acceso. */
function ActasManuales() {
  const [list, setList] = useState<ActaManualItem[] | null>(null);
  useEffect(() => { fetch("/api/actas/manual", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { actas: [] })).then((d) => setList(d.actas ?? [])).catch(() => setList([])); }, []);
  if (!list?.length) return null;
  return (
    <section className="card am-list">
      <div className="am-list-h"><h3>Actas de reuniones presenciales</h3><Link className="btn btn-secondary btn-sm" href="/acta/nueva">+ Nueva</Link></div>
      <div className="am-list-items">
        {list.slice(0, 8).map((a) => (
          <Link key={a.id} href={`/acta/${a.id}`} className="am-item">
            <div><b>{a.cliente}</b><small>{new Date(a.fecha).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })}{a.lugar ? ` · ${a.lugar}` : ""}</small></div>
            <span className="muted">{a.compromisos} compromiso{a.compromisos === 1 ? "" : "s"}{a.gestion ? " · ✓ En Zoho CRM" : ""}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
