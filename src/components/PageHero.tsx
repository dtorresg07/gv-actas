"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Robot } from "./RobotPersonal";

const FRASES = [
  "Cada cliente bien acompañado es un cliente que se queda.",
  "Anticiparte a un problema vale más que resolverlo rápido.",
  "Pequeños seguimientos construyen grandes relaciones.",
  "Detrás de cada solicitud hay alguien esperando tu ayuda.",
  "Escuchar al cliente es la mejor herramienta que tienes.",
  "Lo que haces hoy se nota en la próxima renovación.",
  "Un caso bien contado se resuelve más rápido.",
  "La constancia en el acompañamiento construye confianza.",
  "Hoy ayudas a que miles de personas registren bien su jornada. #YoTeAyudo",
];

/** Banner de cada sección: robot animado, título y una frase que cambia en cada ingreso. */
export function PageHero({ eyebrow, title, lead, children }: { eyebrow: string; title: string; lead?: ReactNode; children?: ReactNode }) {
  const [frase, setFrase] = useState("");
  useEffect(() => {
    let i = Math.floor(Math.random() * FRASES.length);
    try { const u = Number(sessionStorage.getItem("gv-hero-frase")); if (i === u) i = (i + 1) % FRASES.length; sessionStorage.setItem("gv-hero-frase", String(i)); } catch { /* sin almacenamiento */ }
    setFrase(FRASES[i]);
  }, []);
  return (
    <div className="hero page-hero">
      <div className="hero-main">
        <div className="hero-robot"><Robot size={96} /></div>
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
          {lead && <p>{lead}</p>}
          <p className="hero-frase" aria-live="polite">{frase ? `“${frase}”` : " "}</p>
        </div>
      </div>
      {children && <div className="page-hero-actions">{children}</div>}
    </div>
  );
}
