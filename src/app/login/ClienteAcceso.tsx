"use client";
import { useState, type FormEvent } from "react";

type Cuenta = { id: string | null; name: string; css: string | null; kam?: string | null };
type Datos = { nombre: string; correo: string; cargo: string; telefono: string };

/**
 * Acceso de clientes: 1) NIT → búsqueda de la empresa en Zoho CRM, 2) datos de quien solicita, 3) confirmación.
 */
export function ClienteAcceso() {
  const [paso, setPaso] = useState<"nit" | "datos" | "listo">("nit");
  const [nit, setNit] = useState("");
  const [cuentas, setCuentas] = useState<Cuenta[] | null>(null);
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const [datos, setDatos] = useState<Datos>({ nombre: "", correo: "", cargo: "", telefono: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [fin, setFin] = useState<{ empresa: string; css: string | null; nombre: string } | null>(null);

  async function buscar(e: FormEvent) {
    e.preventDefault();
    setMsg(null); setCuentas(null); setCuenta(null);
    const d = nit.replace(/\D/g, "");
    if (d.length < 6) { setMsg("Escribe el NIT de tu empresa, solo números."); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/publico/clientes/nit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nit: d }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.error ?? "No pudimos buscar tu empresa. Intenta de nuevo."); return; }
      const list = (j.cuentas ?? []) as Cuenta[];
      setCuentas(list);
      if (list.length === 1) setCuenta(list[0]);
    } catch { setMsg("No pudimos conectarnos. Revisa tu internet e intenta de nuevo."); }
    finally { setBusy(false); }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!cuenta) return;
    setMsg(null); setBusy(true);
    try {
      const r = await fetch("/api/publico/clientes/registro", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nit, cuenta: { id: cuenta.id, name: cuenta.name }, ...datos }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.error ?? "No pudimos guardar tus datos. Intenta de nuevo."); return; }
      setFin({ empresa: j.empresa, css: j.css, nombre: j.nombre }); setPaso("listo");
      // Acceso directo a "Agenda una sesión con tu CSS" en la Mesa, con los datos ya cargados.
      try {
        sessionStorage.setItem("gv_guest", JSON.stringify({
          nit: j.nit ?? nit.replace(/\D/g, ""), empresa: j.empresa, css: j.css ?? "", cssCorreo: "", kam: cuenta.kam ?? "", sid: j.sid ?? "",
          contacto: datos.nombre.trim().replace(/\s+/g, " "), email: datos.correo.trim().toLowerCase(), telefono: datos.telefono.trim(), cargo: datos.cargo.trim(), pase: j.pase ?? "",
        }));
      } catch { /* sin almacenamiento: entra por el NIT en la Mesa */ }
      setTimeout(() => { window.location.href = "/mesa"; }, 1800);
    } catch { setMsg("No pudimos conectarnos. Revisa tu internet e intenta de nuevo."); }
    finally { setBusy(false); }
  }

  const set = (k: keyof Datos) => (e: React.ChangeEvent<HTMLInputElement>) => setDatos((x) => ({ ...x, [k]: e.target.value }));

  if (paso === "listo" && fin) {
    return (
      <div className="cli-ok" role="status">
        <span className="cli-check" aria-hidden="true">✓</span>
        <h2>¡Listo, {fin.nombre}!</h2>
        <p>Tu acceso quedó asociado a <b>{fin.empresa}</b>.{fin.css ? <> Tu CSS asignada es <b>{fin.css}</b>.</> : null}</p>
        <p className="muted">Te llevamos a agendar una sesión con tu CSS…</p>
        <a className="btn btn-primary" href="/mesa">Ir a agendar mi sesión</a>
      </div>
    );
  }

  return (
    <div className="stack cli" style={{ textAlign: "left" }}>
      <ol className="cli-steps" aria-label="Pasos">
        <li className={paso === "nit" ? "on" : "done"}><span>1</span>Tu empresa</li>
        <li className={paso === "datos" ? "on" : ""}><span>2</span>Tus datos</li>
      </ol>

      {paso === "nit" && (
        <form className="stack" onSubmit={buscar}>
          <label className="fl" htmlFor="cli-nit">NIT de tu empresa</label>
          <div className="cli-row">
            <input className="input" id="cli-nit" inputMode="numeric" autoComplete="off" placeholder="Ej: 900123456" value={nit}
              onChange={(e) => { setNit(e.target.value.replace(/[^\d.\- ]/g, "")); setCuentas(null); setCuenta(null); }} maxLength={20} required />
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Buscando…" : "Buscar"}</button>
          </div>
          <small className="muted">Sin dígito de verificación también sirve. Lo buscamos en nuestro CRM.</small>

          {cuentas && cuentas.length === 0 && (
            <div className="notice err" role="alert">No encontramos una empresa con ese NIT. Revisa el número; si está bien, es posible que tu cuenta todavía no tenga un CSS asignado. Por favor valídalo con el KAM de tu cuenta en GeoVictoria.</div>
          )}
          {cuentas && cuentas.length > 0 && (
            <div className="cli-cuentas" role="radiogroup" aria-label="Tu empresa">
              <span className="fl">{cuentas.length === 1 ? "Encontramos tu empresa" : "Elige tu empresa"}</span>
              {cuentas.map((c) => (
                <button type="button" key={c.id ?? c.name} role="radio" aria-checked={cuenta?.name === c.name && cuenta?.id === c.id}
                  className={`cli-cuenta ${cuenta?.name === c.name && cuenta?.id === c.id ? "on" : ""}`} onClick={() => setCuenta(c)}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" /><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4" /></svg>
                  <span><b>{c.name}</b>{c.css && <small>CSS asignada: {c.css}</small>}</span>
                </button>
              ))}
              {cuenta && !cuenta.css && (
                <div className="notice warn cli-sincss" role="alert">
                  <b>Tu cuenta aún no tiene un CSS asignado.</b> Por favor valida con el KAM de tu cuenta{cuenta.kam ? <>, <b>{cuenta.kam}</b>,</> : ""} para que te asignen uno y puedas agendar tus sesiones.
                </div>
              )}
              <button className="btn btn-primary btn-lg" type="button" disabled={!cuenta || !cuenta.css} onClick={() => { setMsg(null); setPaso("datos"); }}>Sí, es mi empresa · Continuar</button>
            </div>
          )}
        </form>
      )}

      {paso === "datos" && cuenta && (
        <form className="stack" onSubmit={enviar}>
          <div className="cli-picked">
            <span>Empresa asociada</span><b>{cuenta.name}</b>
            <button type="button" className="link-btn" onClick={() => setPaso("nit")}>Cambiar</button>
          </div>
          <label className="fl" htmlFor="cli-nombre">Nombre del solicitante</label>
          <input className="input" id="cli-nombre" autoComplete="name" placeholder="Nombre y apellido" value={datos.nombre} onChange={set("nombre")} required minLength={3} maxLength={120} />
          <label className="fl" htmlFor="cli-correo">Correo</label>
          <input className="input" id="cli-correo" type="email" autoComplete="email" placeholder="nombre@tuempresa.com" value={datos.correo} onChange={set("correo")} required maxLength={160} />
          <div className="cli-2">
            <div className="stack">
              <label className="fl" htmlFor="cli-cargo">Cargo</label>
              <input className="input" id="cli-cargo" autoComplete="organization-title" placeholder="Ej: Jefe de RR. HH." value={datos.cargo} onChange={set("cargo")} required minLength={2} maxLength={100} />
            </div>
            <div className="stack">
              <label className="fl" htmlFor="cli-tel">Teléfono</label>
              <input className="input" id="cli-tel" type="tel" inputMode="tel" autoComplete="tel" placeholder="Ej: 300 123 4567" value={datos.telefono} onChange={set("telefono")} required maxLength={30} />
            </div>
          </div>
          <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>{busy ? "Guardando…" : "Registrar mis datos"}</button>
          <small className="muted">Usamos estos datos solo para atender las solicitudes de tu empresa.</small>
        </form>
      )}

      {msg && <div className="notice err" role="alert">{msg}</div>}
    </div>
  );
}
