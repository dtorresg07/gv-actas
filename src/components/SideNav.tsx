"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { YoTeAyudo } from "./YoTeAyudo";
import { abrirTour } from "./Tour";

const IconReloj = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M9 6h6M9 18h6" /><circle cx="12" cy="12" r="3" /></svg>
);
const IconIngreso = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="m10 17 5-5-5-5" /><path d="M15 12H3" /></svg>
);
const IconActa = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M8 13h8" /><path d="M8 17h5" /></svg>
);
const IconMesa = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></svg>
);

const IconDatos = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg>
);

const IconCartera = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
);

const IconInforme = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3v18h18" /><path d="M7 16v-5M12 16V8M17 16v-3" /></svg>
);

const IconTicket = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z" /><path d="M13 5v2M13 11v2M13 17v2" /></svg>
);

/** Panel lateral izquierdo: Mesa de solicitudes, Generador de actas, Generar tickets, Directorio y Cartera CS. */
export function SideNav({ actualizador = false }: { actualizador?: boolean }) {
  const path = usePathname() ?? "/";
  const enActas = path === "/" || path.startsWith("/acta");
  return (
    <aside className="sidenav" aria-label="Herramientas">
      <span className="sidenav-title">Herramientas</span>
      <a href="/mesa"><IconMesa /><span>Mesa de solicitudes</span></a>
      <Link href="/" className={enActas ? "on" : ""} aria-current={enActas ? "page" : undefined}><IconActa /><span>Generador de actas</span></Link>
      <Link href="/tickets" className={path.startsWith("/tickets") ? "on" : ""} aria-current={path.startsWith("/tickets") ? "page" : undefined}><IconTicket /><span>Generar tickets</span></Link>
      <Link href="/soporte" className={path.startsWith("/soporte") ? "on" : ""} aria-current={path.startsWith("/soporte") ? "page" : undefined}><IconTicket /><span>Tickets de soporte</span></Link>
      <Link href="/actualizador" className={path.startsWith("/actualizador") ? "on" : ""} aria-current={path.startsWith("/actualizador") ? "page" : undefined}><IconDatos /><span>Directorio</span></Link>
      <Link href="/cartera" className={path.startsWith("/cartera") ? "on" : ""} aria-current={path.startsWith("/cartera") ? "page" : undefined}><IconCartera /><span>Cartera CS</span></Link>
      <Link href="/informe" className={path.startsWith("/informe") ? "on" : ""} aria-current={path.startsWith("/informe") ? "page" : undefined}><IconInforme /><span>Informe de Gestión Cuentas</span></Link>
      <Link href="/dispositivos" className={path.startsWith("/dispositivos") ? "on" : ""} aria-current={path.startsWith("/dispositivos") ? "page" : undefined}><IconReloj /><span>Dispositivos por cliente</span></Link>
      {actualizador && <Link href="/ingresos" className={path.startsWith("/ingresos") ? "on" : ""} aria-current={path.startsWith("/ingresos") ? "page" : undefined}><IconIngreso /><span>Ingreso clientes</span></Link>}
      <div className="sidenav-foot"><button type="button" className="link-btn sidenav-tour" onClick={abrirTour}>Ver recorrido</button><YoTeAyudo size={15} /></div>
    </aside>
  );
}
