"use client";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AVATARES, AvatarBot, LISTA_AVATARES, esAvatar, type AvatarId } from "./AvatarBot";
import { AVATAR_EVENTO } from "./RobotPersonal";
/** Guarda el avatar en este navegador y avisa a todos los robots de la página (y a Cartera y la Mesa). */
function publicar(a: AvatarId | null) {
  try { if (a) localStorage.setItem("gv-avatar", a); else localStorage.removeItem("gv-avatar"); } catch { /* */ }
  window.dispatchEvent(new Event(AVATAR_EVENTO));
  document.querySelectorAll("iframe").forEach((f) => { try { f.contentWindow?.postMessage({ gvAvatar: a }, location.origin); } catch { /* */ } });
}

const LS = "gv-avatar";
/** Avatar de la persona en la barra superior; al hacer clic se elige otro. La primera vez se ofrece elegirlo. */
export function AvatarPerfil({ initials, name }: { initials: string; name: string }) {
  const [avatar, setAvatar] = useState<AvatarId | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [sel, setSel] = useState<AvatarId>("geo");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    try { const v = localStorage.getItem(LS); if (esAvatar(v)) setAvatar(v); } catch { /* sin almacenamiento */ }
    let timer: ReturnType<typeof setInterval> | undefined, vivo = true;
    fetch("/api/perfil", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!vivo || !j) return;
      if (esAvatar(j.avatar)) { setAvatar(j.avatar); publicar(j.avatar); return; }
      setAvatar(null); publicar(null); // otra persona en este navegador: no se hereda el avatar
      if (j.preguntado) return;
      // Primera vez: se ofrece cuando no hay otra ventana (bienvenida, sincronización o recorrido).
      timer = setInterval(() => {
        if (document.querySelector(".overlay, .gate-ov, .tour")) return;
        clearInterval(timer); if (vivo) setAbierto(true);
      }, 900);
    }).catch(() => {});
    return () => { vivo = false; if (timer) clearInterval(timer); };
  }, []);

  useEffect(() => { if (abierto) setSel(avatar ?? "geo"); }, [abierto, avatar]);

  const cerrar = useCallback((elegido: AvatarId | null) => {
    setGuardando(true);
    fetch("/api/perfil", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ avatar: elegido }) })
      .catch(() => {}).finally(() => { setGuardando(false); setAbierto(false); });
    if (elegido) { setAvatar(elegido); publicar(elegido); }
  }, []);

  useEffect(() => {
    if (!abierto) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && cerrar(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [abierto, cerrar]);

  return (
    <>
      <button type="button" className="avatar-btn" onClick={() => setAbierto(true)} title="Cambiar mi avatar" aria-label="Cambiar mi avatar">
        {avatar ? <AvatarBot id={avatar} size={38} /> : <span className="avatar" aria-hidden="true">{initials}</span>}
      </button>
      {abierto && createPortal(
        <div className="overlay av-ov" role="dialog" aria-modal="true" aria-labelledby="av-t" onClick={(e) => e.target === e.currentTarget && cerrar(null)}>
          <div className="modal av-modal">
            <div className="av-head">
              <AvatarBot id={sel} size={96} />
              <div><h2 id="av-t">Elige tu avatar</h2><p className="muted">Hola, {name.split(" ")[0]}. Escoge el compañero que te representará en la app. Puedes cambiarlo cuando quieras haciendo clic en él.</p></div>
            </div>
            <div className="av-grid" role="radiogroup" aria-label="Avatares">
              {LISTA_AVATARES.map((id) => (
                <button key={id} type="button" role="radio" aria-checked={sel === id} className={`av-op${sel === id ? " on" : ""}`} onClick={() => setSel(id)}>
                  <AvatarBot id={id} size={64} animado={sel === id} /><span>{AVATARES[id].nombre}</span>
                </button>
              ))}
            </div>
            <div className="av-actions">
              <button type="button" className="link-btn" onClick={() => cerrar(null)} disabled={guardando}>Ahora no</button>
              <button type="button" className="btn btn-primary" onClick={() => cerrar(sel)} disabled={guardando}>{guardando ? "Guardando…" : "Usar este avatar"}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
