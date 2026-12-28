/* Dispositivos por cliente · se ejecuta en clients.geovictoria.com con la sesión de quien lo usa.
   Busca la empresa, entra a ella, lee el Monitor de Relojes y devuelve seriales y nombres a la app. */
(function () {
  var APP = "https://gv-actas.vercel.app/dispositivos";
  if (location.hostname !== "clients.geovictoria.com") {
    if (confirm("Este botón funciona en el Portal Clients de GeoVictoria. ¿Abrirlo ahora?")) location.href = "https://clients.geovictoria.com/";
    return;
  }
  var old = document.getElementById("gvdisp"); if (old) old.remove();
  var css = "#gvdisp{position:fixed;z-index:2147483000;top:16px;right:16px;width:440px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);overflow:auto;background:#fff;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.3);font:14px/1.45 Nunito,Arial,sans-serif;color:#4e4e4e}" +
    "#gvdisp .h{background:linear-gradient(135deg,#ffbb00,#ffcf4d);padding:14px 16px;border-radius:16px 16px 0 0;display:flex;justify-content:space-between;align-items:center}#gvdisp .h b{font-size:16px}" +
    "#gvdisp .x{border:0;background:rgba(255,255,255,.7);border-radius:50%;width:28px;height:28px;cursor:pointer;font-size:16px}#gvdisp .b{padding:14px 16px}" +
    "#gvdisp input{width:100%;box-sizing:border-box;height:40px;border:1px solid #d6dae0;border-radius:10px;padding:0 12px;font:inherit}#gvdisp .row{display:flex;gap:8px;margin-top:8px}" +
    "#gvdisp .btn{border:0;border-radius:10px;padding:9px 14px;font:700 14px Nunito,Arial,sans-serif;cursor:pointer;background:#ffbb00;color:#3d3d3d}#gvdisp .btn.s{background:#eef6fb;color:#0081b3}" +
    "#gvdisp .it{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid #eef0f3}#gvdisp small{color:#7a7f87}#gvdisp .msg{margin-top:10px;color:#646464}" +
    "#gvdisp table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}#gvdisp td,#gvdisp th{padding:6px;border-bottom:1px solid #eef0f3;text-align:left}#gvdisp .on{color:#1f7a45;font-weight:700}#gvdisp .off{color:#b42318;font-weight:700}";
  var st = document.createElement("style"); st.textContent = css;
  var box = document.createElement("div"); box.id = "gvdisp";
  box.innerHTML = '<div class="h"><b>Dispositivos por cliente</b><button class="x" title="Cerrar">×</button></div><div class="b">' +
    '<label for="gvq"><small>Empresa: nombre o ID</small></label><input id="gvq" placeholder="Ej.: MIP INTERNACIONAL o 26766" autocomplete="off">' +
    '<div class="row"><button class="btn" id="gvbuscar">Buscar</button></div><div id="gvres"></div></div>';
  document.body.appendChild(st); document.body.appendChild(box);
  var $ = function (s) { return box.querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var msg = function (t) { $("#gvres").innerHTML = '<div class="msg">' + t + "</div>"; };
  $(".x").onclick = function () { box.remove(); st.remove(); };
  var pre = ""; try { pre = decodeURIComponent((location.hash.match(/gvq=([^&]+)/) || [])[1] || "") || sessionStorage.getItem("gvdisp_q") || ""; } catch (e) {}
  $("#gvq").value = pre;
  $("#gvq").onkeydown = function (e) { if (e.key === "Enter") buscar(); };
  $("#gvbuscar").onclick = buscar;

  function buscar() {
    var q = $("#gvq").value.trim(); if (q.length < 2) return msg("Escribe al menos 2 letras o el ID.");
    try { sessionStorage.setItem("gvdisp_q", q); } catch (e) {}
    var id = /^\d+$/.test(q) ? Number(q) : null;
    msg("Buscando en el portal…");
    fetch("/Admins/BusquedaEmpresasLite", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ NOMBRE_EMPRESA: id ? "" : q, IDENTIFICADOR_EXTERNO: "", ID_EMPRESA: id, GV_IDENTIFIER: null }) })
      .then(function (r) { return r.json(); }).then(function (j) {
        var d = (j && j.data) || [];
        if (!d.length) return msg("No encontramos empresas con «" + esc(q) + "».");
        if (d.length === 1) return elegir(d[0]);
        $("#gvres").innerHTML = '<div class="msg">Elige la empresa:</div>' + d.slice(0, 30).map(function (e, i) {
          return '<div class="it"><span><b>' + esc(e.NOMBRE_EMPRESA) + "</b><br><small>ID " + e.ID_EMPRESA + " · " + esc(e.IDENTIFICADOR_EXTERNO || "") + " · " + esc(e.PAIS_EMPRESA || "") + " · " + esc(e.ESTADO_EMPRESA || "") + '</small></span><button class="btn s" data-i="' + i + '">Ver relojes</button></div>';
        }).join("");
        box.querySelectorAll("[data-i]").forEach(function (b) { b.onclick = function () { elegir(d[+b.dataset.i]); }; });
      }).catch(function () { msg("No pudimos buscar. Revisa que tengas la sesión abierta en el portal."); });
  }

  function elegir(e) {
    msg("Entrando a " + esc(e.NOMBRE_EMPRESA) + " y leyendo el Monitor de Relojes…");
    var body = new URLSearchParams({ idEmpresa: e.ID_EMPRESA, identificadorRazonSocial: "" });
    fetch("/user/cambiarempresa", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" }, body: body })
      .then(function () { return fetch("/attendanceclock/monitor", { credentials: "same-origin" }); })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var t = doc.getElementById("tabla_relojes");
        var relojes = t ? Array.prototype.map.call(t.querySelectorAll("tbody tr"), function (tr) {
          var td = tr.querySelectorAll("td");
          var f = td[4] ? td[4].cloneNode(true) : null; if (f) f.querySelectorAll(".hidden").forEach(function (h) { h.remove(); });
          var color = td[4] ? (td[4].getAttribute("style") || "").toLowerCase() : "";
          var g = td[5] ? (td[5].querySelector("[data-ellipsis]") || td[5]) : null;
          var grupos = g ? (g.getAttribute("data-ellipsis") || g.textContent || "").split(",#,")[0].replace(/\s+/g, " ").replace(/\.\.\.$/, "").trim() : "";
          return { serie: (td[1] && td[1].textContent.trim()) || "", nombre: (td[2] && td[2].textContent.trim()) || "", direccion: (td[3] && td[3].textContent.trim()) || "",
            ultima: f ? f.textContent.replace(/\s+/g, " ").trim() : "", estado: /cc0011|red/.test(color) ? "Offline" : "Online", grupos: grupos };
        }).filter(function (r) { return r.serie || r.nombre; }) : [];
        var dato = { v: 1, id: e.ID_EMPRESA, empresa: e.NOMBRE_EMPRESA, nit: e.IDENTIFICADOR_EXTERNO || "", pais: e.PAIS_EMPRESA || "", at: new Date().toISOString(), relojes: relojes };
        mostrar(dato);
      }).catch(function () { msg("No pudimos leer el Monitor de Relojes de esta empresa."); });
  }

  function mostrar(d) {
    var on = d.relojes.filter(function (r) { return r.estado === "Online"; }).length;
    $("#gvres").innerHTML = '<div class="msg"><b>' + esc(d.empresa) + "</b> · ID " + d.id + "<br>" + d.relojes.length + " relojes · " + on + " online · " + (d.relojes.length - on) + " offline</div>" +
      '<div class="row"><button class="btn" id="gvenviar">Enviar a la app</button><button class="btn s" id="gvcopiar">Copiar</button></div>' +
      "<table><thead><tr><th>Serie</th><th>Nombre</th><th>Estado</th></tr></thead><tbody>" + d.relojes.map(function (r) {
        return "<tr><td>" + esc(r.serie) + "</td><td>" + esc(r.nombre) + '</td><td class="' + (r.estado === "Online" ? "on" : "off") + '">' + r.estado + "</td></tr>";
      }).join("") + "</tbody></table>";
    $("#gvenviar").onclick = function () {
      var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(d)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      window.open(APP + "#d=" + b64, "gvdispositivos");
    };
    $("#gvcopiar").onclick = function () {
      var t = ["Serie\tNombre\tEstado\tÚltima conexión"].concat(d.relojes.map(function (r) { return [r.serie, r.nombre, r.estado, r.ultima].join("\t"); })).join("\n");
      navigator.clipboard.writeText(t).then(function () { $("#gvcopiar").textContent = "¡Copiado!"; });
    };
  }
  if (pre) buscar();
})();
