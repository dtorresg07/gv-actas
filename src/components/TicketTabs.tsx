import Link from "next/link";

/** Pestañas del módulo: crear un ticket o ver el respaldo de borradores. */
export function TicketTabs({ active, total }: { active: "nuevo" | "borradores"; total?: number }) {
  return (
    <nav className="tabs tk-tabs" aria-label="Tickets">
      <Link href="/tickets" className={`tab ${active === "nuevo" ? "on" : ""}`} aria-current={active === "nuevo" ? "page" : undefined}>Nuevo ticket</Link>
      <Link href="/tickets/borradores" className={`tab ${active === "borradores" ? "on" : ""}`} aria-current={active === "borradores" ? "page" : undefined}>
        Borradores{typeof total === "number" ? ` (${total})` : ""}
      </Link>
    </nav>
  );
}
