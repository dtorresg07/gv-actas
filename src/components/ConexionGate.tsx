"use client";
import { signOut } from "next-auth/react";
import { useEffect } from "react";
import { connectZoho, useConnections } from "./useConnections";
import { Robot } from "./RobotPersonal";

/**
 * Mientras la persona no conecte Samu y Zoho, la app queda bloqueada con un aviso:
 * la información (reuniones, cuentas, solicitudes) solo está disponible con las apps sincronizadas.
 */
export function ConexionGate() {
  const c = useConnections();
  const samuOk = c.samu !== false;
  const zohoOk = c.zoho !== false || c.zohoMode === "off";
  const bloqueado = c.samu !== null && c.zoho !== null && (!samuOk || !zohoOk);

  useEffect(() => {
    if (!bloqueado) return;
    document.body.style.overflow = "hidden";
    const t = setInterval(() => c.refresh(), 8000); // al volver de conectar, se desbloquea solo
    return () => { document.body.style.overflow = ""; clearInterval(t); };
  }, [bloqueado, c]);

  if (!bloqueado) return null;
  return (
    <div className="gate-ov" role="dialog" aria-modal="true" aria-labelledby="gate-t">
      <div className="gate-card">
        <div className="gate-bot"><Robot size={96} /></div>
        <h2 id="gate-t">Sincroniza tus apps para empezar</h2>
        <p>La información de la plataforma (reuniones, actas, cuentas, tickets y solicitudes) estará disponible cuando conectes tus cuentas de <b>Samu</b> y <b>Zoho CRM</b>. Solo toma un minuto.</p>
        <ul className="gate-list">
          <li className={samuOk ? "ok" : ""}>
            <span className="gate-dot" aria-hidden="true">{samuOk ? "✓" : "1"}</span>
            <span><b>Samu</b><small>Tus reuniones grabadas, para generar las actas.</small></span>
            {samuOk ? <em>Conectado</em> : <a className="btn btn-primary btn-sm" href="/api/samu/connect">Conectar Samu</a>}
          </li>
          <li className={zohoOk ? "ok" : ""}>
            <span className="gate-dot" aria-hidden="true">{zohoOk ? "✓" : "2"}</span>
            <span><b>Zoho CRM</b><small>Tus cuentas, contactos y tareas de CSS.</small></span>
            {zohoOk ? <em>Conectado</em> : <button className="btn btn-primary btn-sm" onClick={connectZoho}>Conectar Zoho</button>}
          </li>
        </ul>
        <div className="gate-foot">
          <button className="link-btn small" onClick={() => c.refresh()}>Ya las conecté, revisar de nuevo</button>
          <button className="link-btn small" onClick={() => signOut({ callbackUrl: "/login" })}>Cerrar sesión</button>
        </div>
      </div>
    </div>
  );
}
