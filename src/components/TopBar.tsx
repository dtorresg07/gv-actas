"use client";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { Bell } from "./Bell";

export function TopBar({ name, email }: { name: string; email: string }) {
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "GV";
  return (
    <header className="topbar">
      <Link href="/" className="brand">
        <img src="/brand/logo-full-color.svg" alt="GeoVictoria" />
        <span>Generador de actas</span>
      </Link>
      <nav className="mainnav" aria-label="Secciones">
        <Link href="/" className="on">Actas</Link>
        <a href="/mesa">Mesa de solicitudes</a>
      </nav>
      <div className="user">
        <div className="who" style={{ textAlign: "right", lineHeight: 1.25 }}>
          <div style={{ fontWeight: 600 }}>{name}</div>
          <small>{email}</small>
        </div>
        <Bell />
        <span className="avatar" aria-hidden="true">{initials}</span>
        <button className="btn btn-ghost btn-sm" onClick={() => signOut({ callbackUrl: "/login" })}>Cerrar sesión</button>
      </div>
    </header>
  );
}
