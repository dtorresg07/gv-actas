"use client";
import { useEffect, useState } from "react";
import { esAvatar, type AvatarId } from "@/lib/avatares";
import { RobotSvg } from "./Robot";

export const AVATAR_LS = "gv-avatar";
export const AVATAR_EVENTO = "gv-avatar-cambio";
/** Avatar elegido por la persona en este navegador (se actualiza al instante cuando lo cambia). */
export function useAvatar(): AvatarId | null {
  const [a, setA] = useState<AvatarId | null>(null);
  useEffect(() => {
    const leer = () => { try { const v = localStorage.getItem(AVATAR_LS); setA(esAvatar(v) ? v : null); } catch { setA(null); } };
    leer();
    window.addEventListener(AVATAR_EVENTO, leer);
    window.addEventListener("storage", leer);
    return () => { window.removeEventListener(AVATAR_EVENTO, leer); window.removeEventListener("storage", leer); };
  }, []);
  return a;
}
/** Robot de la app con los rasgos del avatar que eligió la persona. */
export function Robot({ size, glow, personal = true }: { size?: number; glow?: boolean; personal?: boolean }) {
  const a = useAvatar();
  return <RobotSvg size={size} glow={glow} avatar={personal ? a : null} />;
}
