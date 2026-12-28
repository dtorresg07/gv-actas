// Escribe el correo en la página de ingreso del Portal Clients. La contraseña nunca pasa por la extensión.
chrome.storage.local.get("correo").then(({ correo }) => {
  if (!correo) return;
  let n = 0;
  const t = setInterval(() => {
    const u = document.querySelector('input[name="usuario"]');
    if (u || ++n > 40) clearInterval(t);
    if (!u || u.value) return;
    u.value = correo;
    u.dispatchEvent(new Event("input", { bubbles: true }));
    u.dispatchEvent(new Event("change", { bubbles: true }));
    const p = document.querySelector('input[type="password"]');
    if (p) p.focus();
  }, 250);
});
