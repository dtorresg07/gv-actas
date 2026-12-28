// Puente entre la app (gv-actas.vercel.app) y el Portal Clients: usa la sesión del portal de quien lo instaló.
const PORTAL = "https://clients.geovictoria.com";
const VERSION = chrome.runtime.getManifest().version;

async function portal(path, init = {}) {
  const r = await fetch(PORTAL + path, { credentials: "include", redirect: "follow", ...init });
  const ct = r.headers.get("content-type") || "";
  // Sin sesión el portal redirige al ingreso de Microsoft.
  const logueado = r.ok && new URL(r.url).hostname === "clients.geovictoria.com" && !/login|account|signin/i.test(new URL(r.url).pathname);
  return { r, ct, logueado };
}
async function buscar(q) {
  const id = /^\d+$/.test(q) ? Number(q) : null;
  const { r, ct, logueado } = await portal("/Admins/BusquedaEmpresasLite", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ NOMBRE_EMPRESA: id ? "" : q, IDENTIFICADOR_EXTERNO: "", ID_EMPRESA: id, GV_IDENTIFIER: null }),
  });
  if (!logueado || !ct.includes("json")) return { logueado: false };
  const j = await r.json();
  return { logueado: true, empresas: (j && j.data) || [] };
}
async function relojes(id) {
  const body = new URLSearchParams({ idEmpresa: String(id), identificadorRazonSocial: "" });
  const c = await portal("/user/cambiarempresa", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" }, body });
  if (!c.logueado) return { logueado: false };
  const { r, logueado } = await portal("/attendanceclock/monitor");
  if (!logueado) return { logueado: false };
  return { logueado: true, html: await r.text() };
}
// Reportes › Revisión › Monitor de relojes: pide el informe Excel al portal, espera a que esté listo y lo devuelve en base64.
async function informe(id) {
  const H = { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" };
  const c = await portal("/user/cambiarempresa", { method: "POST", headers: H, body: new URLSearchParams({ idEmpresa: String(id), identificadorRazonSocial: "" }) });
  if (!c.logueado) return { logueado: false };
  const d = new Date(); const f = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  const guid = crypto.randomUUID();
  const e = await portal("/reports/export/extenso", { method: "POST", headers: H, body: new URLSearchParams({ IdEmpresaReporte: String(id), language: "es-cl", guidReporteSolicitado: guid, nombreReporte: "ReporteListadoRelojes", direccion_orden: "asc", tipoFormatoReporte: "Excel", Fecha_Raw: `${f}-${f}` }) });
  if (!e.logueado) return { logueado: false };
  let url = "";
  const t = (await e.r.text()).replace(/^"|"$/g, "");
  if (t !== "ok" && t.startsWith("/")) url = t;
  for (let i = 0; !url && i < 40; i++) {
    await new Promise((ok) => setTimeout(ok, 1500));
    const p = await portal("/reports/export/comprobarestadoreporteextenso", { method: "POST", headers: H, body: new URLSearchParams({ guid, guidReporteSolicitado: guid }) });
    if (!p.logueado) return { logueado: false };
    const j = await p.r.json().catch(() => ({}));
    if (j.completado && j.url) url = j.url;
  }
  if (!url) return { logueado: true, error: "El portal no terminó de generar el informe. Intenta de nuevo." };
  const x = await portal(url);
  const b = new Uint8Array(await x.r.arrayBuffer());
  let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return { logueado: true, xlsx: btoa(s) };
}
let ventana = null;
chrome.runtime.onMessageExternal.addListener((msg, _sender, reply) => {
  (async () => {
    try {
      if (msg?.tipo === "ping") return reply({ ok: true, version: VERSION });
      if (msg?.tipo === "sesion") { const s = await buscar("__gv_ping__"); return reply({ ok: true, logueado: s.logueado }); }
      if (msg?.tipo === "login") {
        // Ingreso con correo y contraseña del Portal Clients: se abre su página de ingreso con el correo ya escrito; la contraseña la escribe la persona.
        const correo = String(msg.correo || "").trim().slice(0, 200);
        await chrome.storage.local.set({ correo });
        if (ventana != null) { try { await chrome.windows.update(ventana, { focused: true }); return reply({ ok: true }); } catch { ventana = null; } }
        const w = await chrome.windows.create({ url: PORTAL + "/account/login?ReturnUrl=%2fattendanceclock%2fmonitor", type: "popup", width: 520, height: 760 });
        ventana = w.id; return reply({ ok: true });
      }
      if (msg?.tipo === "cerrarLogin") { if (ventana != null) { try { await chrome.windows.remove(ventana); } catch {} ventana = null; } return reply({ ok: true }); }
      if (msg?.tipo === "buscar") return reply({ ok: true, ...(await buscar(String(msg.q || "").slice(0, 120))) });
      if (msg?.tipo === "informe") return reply({ ok: true, ...(await informe(Number(msg.id))) });
      if (msg?.tipo === "relojes") return reply({ ok: true, ...(await relojes(Number(msg.id))) });
      reply({ ok: false, error: "Mensaje no reconocido" });
    } catch (e) { reply({ ok: false, error: String((e && e.message) || e) }); }
  })();
  return true; // respuesta asíncrona
});
chrome.windows.onRemoved.addListener((id) => { if (id === ventana) ventana = null; });
