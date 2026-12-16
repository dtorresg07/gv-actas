"use client";
import { ConexionGate } from "./ConexionGate";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { Bell } from "./Bell";
import { SideNav } from "./SideNav";

export function TopBar({ name, email, section = "Generador de actas" }: { name: string; email: string; section?: string }) {
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "GV";
  return (
    <>
    <SideNav />
    <ConexionGate />
    <header className="topbar">
      <Link href="/" className="brand">
        <img src="/brand/logo-full-color.svg" alt="GeoVictoria" />
        <span>{section}</span>
      </Link>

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
    </>
  );
}
