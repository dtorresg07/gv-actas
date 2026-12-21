"use client";
import { ConexionGate } from "./ConexionGate";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { Bell } from "./Bell";
import { SideNav } from "./SideNav";
import { puedeActualizar } from "@/lib/colaboradores";
import { Tour } from "./Tour";
import { AvatarPerfil } from "./AvatarPerfil";

export function TopBar({ name, email, section }: { name: string; email: string; section?: string }) {
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "GV";
  return (
    <>
    <SideNav actualizador={puedeActualizar(email)} />
    <ConexionGate />
    <Tour />
    <header className="topbar">
      <Link href="/" className="brand">
        <img src="/brand/logo-full-color.svg" alt="GeoVictoria" />
        {section && <span>{section}</span>}
      </Link>

      <div className="user">
        <div className="who" style={{ textAlign: "right", lineHeight: 1.25 }}>
          <div style={{ fontWeight: 600 }}>{name}</div>
          <small>{email}</small>
        </div>
        <Bell />
        <AvatarPerfil initials={initials} name={name} />
        <button className="btn btn-ghost btn-sm" onClick={() => signOut({ callbackUrl: "/login" })}>Cerrar sesión</button>
      </div>
    </header>
    </>
  );
}
