"use client";
import { useEffect, useRef, useState } from "react";

export type Account = { id: string; name: string; owner?: string };

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
/** Palabra más distintiva del nombre del cliente para la primera búsqueda ("Bacu Foods S.A." → "Bacu Foods"). */
const seed = (s: string) => s.replace(/\b(s\.?a\.?s?|ltda|limitada|s\.?a\.?c|e\.?i\.?r\.?l|spa|inc|corp)\.?$/i, "").trim();

/**
 * Buscador de empresas de Zoho (módulo Cuentas). Arranca con el cliente del acta y,
 * si hay una sola coincidencia exacta, la deja elegida. La persona puede cambiarla.
 */
export function AccountPicker({ initial, value, onChange, disabled }: { initial: string; value: Account | null; onChange: (a: Account | null) => void; disabled?: boolean }) {
  const [q, setQ] = useState(seed(initial));
  const [list, setList] = useState<Account[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const first = useRef(true);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value) return;
    const term = q.trim();
    if (term.length < 2) { setList([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/zoho/accounts?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        const d = r.ok ? await r.json() : { cuentas: [] };
        const cuentas: Account[] = d.cuentas ?? [];
        setList(cuentas); setActive(0);
        if (first.current) {
          first.current = false;
          const exact = cuentas.filter((c) => fold(c.name) === fold(initial) || fold(seed(c.name)) === fold(seed(initial)));
          if (exact.length === 1) { onChange(exact[0]); return; }
          if (cuentas.length) setOpen(true);
        } else setOpen(true);
      } catch { /* búsqueda cancelada */ } finally { setLoading(false); }
    }, first.current ? 0 : 300);
    return () => { clearTimeout(t); ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, value]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function pick(a: Account) { onChange(a); setOpen(false); }

  if (value) {
    return (
      <div className="acc-picked">
        <svg className="acc-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" /><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" /><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" /><path d="M10 6h4M10 10h4M10 14h4M10 18h4" /></svg>
        <span className="acc-name"><b>{value.name}</b>{value.owner && <small>Dueño en Zoho: {value.owner}</small>}</span>
        {!disabled && <button type="button" className="link-btn" onClick={() => { onChange(null); setOpen(true); }}>Cambiar</button>}
      </div>
    );
  }

  return (
    <div className="acc" ref={box}>
      <input
        className="search acc-input" value={q} disabled={disabled} placeholder="Busca la empresa en Zoho…"
        role="combobox" aria-expanded={open} aria-controls="acc-list" aria-autocomplete="list"
        onFocus={() => list.length && setOpen(true)}
        onChange={(e) => { first.current = false; setQ(e.target.value); }}
        onKeyDown={(e) => {
          if (!open || !list.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, list.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          if (e.key === "Enter") { e.preventDefault(); pick(list[active]); }
          if (e.key === "Escape") setOpen(false);
        }}
      />
      {loading && <span className="acc-spin" aria-hidden="true" />}
      {open && (
        <ul className="acc-list" id="acc-list" role="listbox">
          {list.length === 0 && !loading && <li className="acc-empty">{q.trim().length < 2 ? "Escribe al menos 2 letras." : `No hay empresas que coincidan con “${q.trim()}”.`}</li>}
          {list.map((a, i) => (
            <li key={a.id} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(a); }}>
              <b>{a.name}</b>{a.owner && <small>{a.owner}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
