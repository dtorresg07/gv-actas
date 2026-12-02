"use client";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Elegir cómo se ingresa: colaborador GeoVictoria (toda la app) o cliente.
 * El espacio de clientes queda reservado: por ahora no muestra herramientas (se configura más adelante).
 */
export function RoleTabs({ colaborador, cliente }: { colaborador: ReactNode; cliente: ReactNode }) {
  const [rol, setRol] = useState<"colaborador" | "cliente">("colaborador");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("perfil");
    if (q === "cliente") setRol("cliente");
  }, []);
  function pick(r: "colaborador" | "cliente") {
    setRol(r);
    const u = new URL(window.location.href);
    if (r === "cliente") u.searchParams.set("perfil", "cliente"); else u.searchParams.delete("perfil");
    window.history.replaceState(null, "", u.toString());
  }
  return (
    <>
      <div className="role-tabs" role="tablist" aria-label="¿Cómo ingresas?">
        <button role="tab" aria-selected={rol === "colaborador"} className={rol === "colaborador" ? "on" : ""} onClick={() => pick("colaborador")}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          <span><b>Soy colaborador</b><small>Equipo GeoVictoria</small></span>
        </button>
        <button role="tab" aria-selected={rol === "cliente"} className={rol === "cliente" ? "on" : ""} onClick={() => pick("cliente")}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" /><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4" /></svg>
          <span><b>Soy cliente</b><small>Empresa que usa GeoVictoria</small></span>
        </button>
      </div>
      <div role="tabpanel">{rol === "colaborador" ? colaborador : cliente}</div>
    </>
  );
}
