"use client";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Robot } from "./RobotPersonal";

type Paso = { sel?: string; titulo: string; texto: string };
const PASOS: Paso[] = [
  { titulo: "Te damos un recorrido rápido", texto: "En un minuto te mostramos para qué sirve cada herramienta. Puedes saltarlo cuando quieras y volver a verlo desde el menú." },
  { sel: '.sidenav a[href="/mesa"]', titulo: "Mesa de solicitudes", texto: "Aquí llegan las solicitudes de revisión y las reuniones que agendan los clientes. Cada caso tiene su SLA en horario laboral, su plan y su seguimiento, y queda en CSS Tareas. También puedes crear una solicitud a partir de un correo." },
  { sel: '.sidenav a[href="/"]', titulo: "Generador de actas", texto: "Eliges una reunión de Samu y la IA arma el acta: temas, acuerdos y compromisos. La envías por correo, WhatsApp o Teams, revisas la transcripción real y queda registrada en CSS Tareas. Las reuniones presenciales las creas como acta manual." },
  { sel: '.sidenav a[href="/tickets"]', titulo: "Generar tickets", texto: "Escribes o dictas el caso y la IA lo ordena para soporte. Con el NIT trae la cuenta del CRM y copia al KAM asignado." },
  { sel: '.sidenav a[href="/soporte"]', titulo: "Tickets de soporte", texto: "Todos los tickets de tus cuentas en Zoho Desk: los que creó el CSS y los que envió el cliente, con su categoría de consulta. Filtras, descargas en Excel y armas la respuesta para el cliente con la solución de Soporte." },
  { sel: '.sidenav a[href="/actualizador"]', titulo: "Directorio", texto: "Los contactos de cada empresa y el Directorio de administradores. Quienes tienen acceso al Actualizador de datos cargan un Excel y los contactos se actualizan en Zoho CRM sin duplicarse." },
  { sel: '.sidenav a[href="/cartera"]', titulo: "Cartera CS", texto: "La ficha completa de cada cuenta en un solo lugar: tickets, actas, pendientes, contactos, correos y solicitudes de la Mesa. Haz clic en una cuenta para ver todo." },
  { sel: '.sidenav a[href="/informe"]', titulo: "Informe de Gestión Cuentas", texto: "Eliges las empresas y el mes, y se genera el informe de soporte con la marca GeoVictoria. Lo revisas, ajustas lo que necesites y lo descargas en PowerPoint o PDF." },
  { titulo: "¡Listo para empezar!", texto: "Ya conoces las herramientas. Si quieres repasar, abre «Ver recorrido» al final del menú. #YoTeAyudo" },
];
const EVENTO = "gv-tour-abrir";
/** Abre el recorrido desde cualquier parte (p. ej. el enlace del menú). */
export const abrirTour = () => window.dispatchEvent(new Event(EVENTO));

export function Tour() {
  const [abierto, setAbierto] = useState(false);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  // Primera vez: se muestra cuando no hay otra ventana encima (bienvenida o sincronización).
  useEffect(() => {
    let vivo = true, timer: ReturnType<typeof setInterval> | undefined;
    const abrir = () => { setI(0); setAbierto(true); };
    window.addEventListener(EVENTO, abrir);
    fetch("/api/tour", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!vivo || !j) return;
      let visto = j.visto;
      if (visto === null) { try { visto = localStorage.getItem("gv-tour-v1") === "1"; } catch { visto = true; } }
      if (visto) return;
      timer = setInterval(() => {
        if (document.querySelector(".overlay, .gate-ov")) return;
        clearInterval(timer); if (vivo) abrir();
      }, 700);
    }).catch(() => {});
    return () => { vivo = false; if (timer) clearInterval(timer); window.removeEventListener(EVENTO, abrir); };
  }, []);

  const paso = PASOS[i];
  const medir = useCallback(() => {
    const el = paso?.sel ? document.querySelector<HTMLElement>(paso.sel) : null;
    const r = el?.getBoundingClientRect();
    setRect(r && r.width > 0 && r.height > 0 ? r : null);
  }, [paso]);
  useLayoutEffect(() => {
    if (!abierto) return;
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [abierto, medir]);

  const cerrar = useCallback(() => {
    setAbierto(false);
    try { localStorage.setItem("gv-tour-v1", "1"); } catch { /* ignorar */ }
    fetch("/api/tour", { method: "POST" }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!abierto) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
      else if (e.key === "ArrowRight") setI((x) => Math.min(PASOS.length - 1, x + 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [abierto, cerrar]);

  if (!abierto || !paso) return null;
  const ultimo = i === PASOS.length - 1;
  const pad = 6;
  const card: React.CSSProperties = rect
    ? { left: Math.min(rect.right + 18, window.innerWidth - 380), top: Math.max(16, Math.min(rect.top - 20, window.innerHeight - 300)) }
    : { left: "50%", top: "50%", transform: "translate(-50%, -50%)" };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-t">
      {rect ? <div className="tour-spot" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} /> : <div className="tour-dim" />}
      <div className={`tour-card${rect ? " tour-card-side" : " tour-card-center"}`} style={card}>
        {!rect && <div className="tour-bot"><Robot size={72} /></div>}
        <div className="tour-n">{i + 1} de {PASOS.length}</div>
        <h3 id="tour-t">{paso.titulo}</h3>
        <p>{paso.texto}</p>
        <div className="tour-dots" aria-hidden="true">{PASOS.map((_, k) => <span key={k} className={k === i ? "on" : ""} />)}</div>
        <div className="tour-actions">
          {!ultimo ? <button type="button" className="link-btn" onClick={cerrar}>Saltar recorrido</button> : <span />}
          <div style={{ display: "flex", gap: 8 }}>
            {i > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setI(i - 1)}>Anterior</button>}
            <button type="button" className="btn btn-primary btn-sm" autoFocus onClick={() => (ultimo ? cerrar() : setI(i + 1))}>{ultimo ? "Empezar" : i === 0 ? "Comenzar" : "Siguiente"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
