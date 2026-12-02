"use client";
import type { MeetingSummary } from "@/lib/types";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Lunes de la semana de esa fecha (hora local). */
export function weekStart(d: Date): Date {
  const s = startOfDay(d);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

/** Indicador de reuniones del usuario: hoy, esta semana (por día) y la semana pasada. */
export function MeetingStats({ meetings, complete }: { meetings: MeetingSummary[]; complete: boolean }) {
  const now = new Date();
  const today = startOfDay(now);
  const wk = weekStart(now);
  const prevWk = new Date(wk); prevWk.setDate(wk.getDate() - 7);

  const byDay = new Map<string, { total: number; clientes: number }>();
  for (const m of meetings) {
    const d = new Date(m.date);
    if (isNaN(d.getTime())) continue;
    const k = dayKey(d);
    const v = byDay.get(k) ?? { total: 0, clientes: 0 };
    v.total++; if (!m.internal) v.clientes++;
    byDay.set(k, v);
  }
  const count = (from: Date, to: Date) => {
    let total = 0, clientes = 0;
    for (const d = new Date(from); d < to; d.setDate(d.getDate() + 1)) { const v = byDay.get(dayKey(d)); if (v) { total += v.total; clientes += v.clientes; } }
    return { total, clientes };
  };
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  const hoy = count(today, tomorrow);
  const semana = count(wk, tomorrow);
  const pasada = count(prevWk, wk);
  // Días hábiles transcurridos esta semana (para el promedio).
  const habiles = Math.max(1, Math.min(5, ((now.getDay() + 6) % 7) + 1));
  const promedio = semana.total / habiles;
  const delta = semana.total - pasada.total;

  const dias = DIAS.map((label, i) => {
    const d = new Date(wk); d.setDate(wk.getDate() + i);
    return { label, n: byDay.get(dayKey(d))?.total ?? 0, isToday: dayKey(d) === dayKey(today), future: d > today };
  });
  const max = Math.max(1, ...dias.map((d) => d.n));
  const pre = complete ? "" : "≥ ";

  return (
    <section className="mstats" aria-label="Tus reuniones por día y por semana">
      <div className="mstat">
        <span className="mstat-lbl">Hoy</span>
        <span className="mstat-num">{hoy.total}</span>
        <small>{hoy.clientes} con clientes</small>
      </div>
      <div className="mstat">
        <span className="mstat-lbl">Esta semana</span>
        <span className="mstat-num">{semana.total}</span>
        <small>{semana.clientes} con clientes · {promedio.toLocaleString("es", { maximumFractionDigits: 1 })} por día hábil</small>
      </div>
      <div className="mstat">
        <span className="mstat-lbl">Semana pasada</span>
        <span className="mstat-num">{pre}{pasada.total}</span>
        <small>{complete
          ? delta === 0 ? "Igual que esta semana" : `${Math.abs(delta)} ${delta > 0 ? "menos" : "más"} que esta semana`
          : "Cargando reuniones anteriores…"}</small>
      </div>
      <div className="mstat mstat-week">
        <span className="mstat-lbl">Reuniones por día · esta semana</span>
        <div className="mbars" role="img" aria-label={dias.map((d) => `${d.label}: ${d.n}`).join(", ")}>
          {dias.map((d) => (
            <div key={d.label} className={`mbar ${d.isToday ? "today" : ""} ${d.future ? "future" : ""}`} title={`${d.label}: ${d.n} reunión(es)`}>
              <span className="mbar-n">{d.future ? "" : d.n}</span>
              <span className="mbar-col"><span style={{ height: `${d.future ? 0 : Math.max(d.n ? 8 : 2, (d.n / max) * 100)}%` }} /></span>
              <span className="mbar-l">{d.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
