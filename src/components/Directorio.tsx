"use client";
import { PageHero } from "./PageHero";
import { useEffect, useState } from "react";
import { ActualizadorDatos } from "./ActualizadorDatos";
import { DirectorioAdmins } from "./DirectorioAdmins";

type Tab = "actualizador" | "administradores";

/** Directorio: Actualizador de datos (subir Excel) y Directorio de administradores (historial de contactos). */
export function Directorio() {
  const [tab, setTab] = useState<Tab>("actualizador");
  useEffect(() => { if (new URLSearchParams(location.search).get("tab") === "administradores") setTab("administradores"); }, []);
  const ir = (t: Tab) => { setTab(t); history.replaceState(null, "", t === "administradores" ? "?tab=administradores" : location.pathname); };
  return (
    <>
      <PageHero eyebrow="Datos de clientes" title="Directorio" lead="Actualiza los contactos de las cuentas en Zoho CRM desde un Excel y consulta el directorio de administradores." />
      <div className="dir-tabs" role="tablist" aria-label="Directorio">
        <button type="button" role="tab" aria-selected={tab === "actualizador"} className={tab === "actualizador" ? "on" : ""} onClick={() => ir("actualizador")}>Actualizador de datos</button>
        <button type="button" role="tab" aria-selected={tab === "administradores"} className={tab === "administradores" ? "on" : ""} onClick={() => ir("administradores")}>Directorio de administradores</button>
      </div>
      {tab === "actualizador" ? <ActualizadorDatos /> : <DirectorioAdmins />}
    </>
  );
}
