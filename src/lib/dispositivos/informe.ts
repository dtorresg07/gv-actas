import { strFromU8, unzipSync } from "fflate";

/** Un reloj tal como viene en el informe «Monitor de relojes» del Portal Clients. */
export type RelojInforme = {
  serie: string; nombre: string; direccion: string; ultima: string; estado: "Online" | "Offline"; grupos: string;
  modelo?: string; tipo?: string; facial?: string; acceso?: string; firmware?: string; zona?: string; razon?: string; dias?: number | null;
};

const celdaRef = (r: string) => { const m = /^([A-Z]+)/.exec(r); let n = 0; for (const ch of m ? m[1] : "A") n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** Lee el .xlsx del portal. Los encabezados vienen como texto enriquecido con prefijo de espacio de nombres, por eso se lee el XML directo. */
export function leerXlsx(datos: string | Uint8Array): Record<string, Record<string, string>[]> {
  let u8: Uint8Array;
  if (typeof datos === "string") { const bin = atob(datos); u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); } else u8 = datos;
  const z = unzipSync(u8);
  const P = new DOMParser();
  const xml = (p: string) => (z[p] ? P.parseFromString(strFromU8(z[p]), "application/xml") : null);
  const ss = Array.from(xml("xl/sharedStrings.xml")?.getElementsByTagNameNS("*", "si") ?? []).map((si) => Array.from(si.getElementsByTagNameNS("*", "t")).map((t) => t.textContent ?? "").join(""));
  const rels: Record<string, string> = {};
  for (const r of Array.from(xml("xl/_rels/workbook.xml.rels")?.getElementsByTagNameNS("*", "Relationship") ?? [])) rels[r.getAttribute("Id") ?? ""] = (r.getAttribute("Target") ?? "").replace(/^\/?(xl\/)?/, "xl/");
  const out: Record<string, Record<string, string>[]> = {};
  for (const sh of Array.from(xml("xl/workbook.xml")?.getElementsByTagNameNS("*", "sheet") ?? [])) {
    const rid = sh.getAttribute("r:id") ?? Array.from(sh.attributes).find((a) => a.name.endsWith(":id"))?.value ?? "";
    const doc = xml(rels[rid] ?? ""); if (!doc) continue;
    const filas = Array.from(doc.getElementsByTagNameNS("*", "row")).map((row) => {
      const v: string[] = [];
      for (const c of Array.from(row.getElementsByTagNameNS("*", "c"))) {
        const t = c.getAttribute("t"); const val = c.getElementsByTagNameNS("*", "v")[0]?.textContent ?? "";
        v[celdaRef(c.getAttribute("r") ?? "A")] = t === "s" ? ss[Number(val)] ?? "" : t === "inlineStr" ? Array.from(c.getElementsByTagNameNS("*", "t")).map((x) => x.textContent).join("") : val;
      }
      return v;
    });
    const cab = (filas[0] ?? []).map((h) => (h ?? "").trim());
    out[sh.getAttribute("name") ?? ""] = filas.slice(1).filter((f) => f.some(Boolean)).map((f) => Object.fromEntries(cab.map((h, i) => [h, (f[i] ?? "").trim()]).filter(([h]) => h)));
  }
  return out;
}

/** "24-12-2026 11:36:16" → días desde la última conexión. */
export function diasDesde(s: string, ahora = Date.now()): number | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})/.exec(s.trim());
  if (!m) return null;
  const d = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] + 5, +m[5]); // hora de Colombia (UTC-5)
  return Math.max(0, Math.floor((ahora - d) / 86400000));
}

/** Arma los relojes desde las hojas «Monitoreo de Relojes», «Configuración Relojes» y «Razones Sociales». */
export function relojesDelInforme(h: Record<string, Record<string, string>[]>, ahora = Date.now()): { relojes: RelojInforme[]; empresa: string; nit: string; estadoEmpresa: string } {
  const hoja = (n: string) => h[Object.keys(h).find((k) => k.toLowerCase().includes(n)) ?? ""] ?? [];
  const mon = hoja("monitoreo"), conf = hoja("configuraci"), raz = hoja("razon");
  const grupos = new Map<string, string[]>();
  for (const r of conf) if (/^s/i.test(r["Habilitado"] ?? "") && r["Descripción Grupo"]) { const k = r["SN Reloj Control"]; grupos.set(k, [...(grupos.get(k) ?? []), r["Descripción Grupo"]]); }
  const razones = new Map<string, string>();
  for (const r of raz) razones.set(r["SN Reloj Control"], [razones.get(r["SN Reloj Control"]), r["Nombre de la razón social"]].filter(Boolean).join(", "));
  const base = mon.length ? mon : [...new Map(conf.map((r) => [r["SN Reloj Control"], r])).values()];
  const relojes = base.map((r) => {
    const serie = r["SN Reloj Control"] ?? ""; const ultima = r["Ultima Conexión"] ?? ""; const dias = diasDesde(ultima, ahora);
    return {
      serie, nombre: r["Descripción reloj"] ?? "", direccion: r["Dirección"] ?? "", ultima, dias,
      estado: dias != null && dias < 1 ? "Online" : "Offline",
      grupos: (grupos.get(serie) ?? []).join(", "),
      modelo: r["Modelo"] ?? "", tipo: r["Tipo de reloj control"] ?? "", facial: r["Facial"] ?? "", acceso: r["Acceso"] ?? "",
      firmware: r["Versión Firmware"] ?? "", zona: r["Zona horaria"] ?? "", razon: razones.get(serie) ?? "",
    } as RelojInforme;
  }).filter((r) => r.serie);
  const m0 = mon[0] ?? {};
  return { relojes, empresa: m0["EMPRESA"] ?? "", nit: m0["Rut Empresa"] ?? "", estadoEmpresa: m0["Estado Empresa"] ?? "" };
}
