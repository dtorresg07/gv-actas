"use client";
import { useCallback, useEffect, useState } from "react";
import type { Aviso, Pendiente } from "@/lib/seguimiento";

export type Inbox = { activo: boolean; pendientes: Pendiente[]; avisos: Aviso[]; noLeidos: number };

/** Pendientes a cargo de la persona y avisos de cambios. Se refresca cada 2 minutos y al volver a la pestaña. */
export function useAvisos() {
  const [data, setData] = useState<Inbox | null>(null);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/avisos", { cache: "no-store" });
      if (r.ok) setData(await r.json());
    } catch { /* sin conexión: se reintenta en el próximo ciclo */ }
  }, []);
  useEffect(() => {
    refresh();
    const id = setInterval(() => document.visibilityState === "visible" && refresh(), 120_000);
    const onVis = () => document.visibilityState === "visible" && refresh();
    const onChange = () => refresh();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("gv-avisos", onChange);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("gv-avisos", onChange); };
  }, [refresh]);
  return { data, refresh };
}

/** Avisa a los demás componentes de la página que algo cambió (p. ej. un estado). */
export const avisosChanged = () => window.dispatchEvent(new Event("gv-avisos"));
