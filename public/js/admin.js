(function () {
  var $ = function (s) { return document.querySelector(s); };
  var cobertura = [], CAT = { rubros: [], ciudades: [] }, MAX_SV = 16, MAX_COB = 14;
  try { CAT = JSON.parse(document.getElementById("catalogo").textContent); } catch (e) {}
  var COB_BASE = ["Centro y Zona Dorada", "Zona Conurbada", "Parques Industriales", "Puentes Internacionales"];
  var COB_SUG = ["Centro", "Zona conurbada", "Parques industriales", "Puentes internacionales", "Aeropuerto", "Zona de hospitales", "Zona turística", "Universidades", "Central de autobuses", "Zona residencial", "Foráneos"];
  var BOTON = { local: "Pedir taxi", puentes: "Cotizar cruce", aeropuertos: "Cotizar viaje", medico: "Reservar traslado", paqueteria: "Enviar paquete", empresas: "Consultar convenio", cfdi: "Pedir con factura", hora: "Reservar chofer", eventos: "Cotizar evento", adultos: "Pedir apoyo", escolar: "Cotizar traslado" };
  var clave = "", D = null, filtro = "todos", q = "", editando = null, editF = null, editP = null, tToast = 0;
  try { clave = sessionStorage.getItem("rexi-admin") || ""; } catch (e) {}
  var SITIO = location.origin;
  var CAMPOS = ["nombre", "telefono", "id", "titulo", "zona", "ciudad", "placa", "unidad", "flota", "plan", "pago", "referido", "fechaAlta"];
  var PLAN = { tarjeta: "Tarjeta", pro: "Chofer Pro", flota: "Flota" };
  function el(t, a, kids) {
    var n = document.createElement(t);
    for (var k in (a || {})) { if (k === "text") n.textContent = a[k]; else if (k === "onclick") n.onclick = a[k]; else n.setAttribute(k, a[k]); }
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function toast(msg, error) {
    var t = $("#toast"); t.textContent = ""; t.className = error ? "error" : "";
    t.appendChild(el("span", { text: msg })); t.appendChild(el("button", { text: "Cerrar", onclick: function () { t.hidden = true; } }));
    t.hidden = false; clearTimeout(tToast); tToast = setTimeout(function () { t.hidden = true; }, error ? 9000 : 6000);
  }
  function api(ruta, cuerpo) {
    return fetch("/api/admin/" + ruta, { method: cuerpo ? "POST" : "GET", headers: { "x-admin": clave, "content-type": "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
      .then(function (r) { return r.json().catch(function () { return { error: "Respuesta no válida del servidor." }; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Error " + r.status); return j; }); });
  }
  var PUB = "Publicado en GitHub. El sitio se actualiza solo en 1 o 2 minutos.";
  function slug(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }
  function tel(c) { var d = String(c.telefono || "").replace(/\D/g, "").slice(-10); return d.length === 10 ? d.slice(0, 3) + " " + d.slice(3, 6) + " " + d.slice(6) : d; }
  function iniciales(n) { var p = n.trim().split(/\s+/); return ((p[0] || "?")[0] + (p.length > 1 ? p[1][0] : "")).toUpperCase(); }
  function tono(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function copiar(t, msg) { try { navigator.clipboard.writeText(t).then(function () { toast(msg); }); } catch (e) { prompt("Copia el texto:", t); } }
  function sinPin(c) { return c.activo !== false && D.conPin.indexOf(c.id) < 0; }

  function cargar() {
    return api("datos").then(function (d) { D = d; $("#login").hidden = true; $("#app").hidden = false; try { sessionStorage.setItem("rexi-admin", clave); } catch (e) {} pintar(); });
  }
  function pintar() { pintarResumen(); pintarC(); pintarF(); pintarP(); pintarI(); pintarM(); }

  function pintarResumen() {
    var n = D.choferes, act = n.filter(function (c) { return c.activo !== false; }).length;
    var items = [["todos", n.length, "Todos"], ["activos", act, "Activos"], ["off", n.length - act, "Desactivados"], ["sinpin", n.filter(sinPin).length, "Sin PIN"]];
    var r = $("#resumen"); r.textContent = "";
    items.forEach(function (i) {
      r.appendChild(el("button", { "aria-pressed": String(filtro === i[0]), onclick: function () { filtro = i[0]; pintarResumen(); pintarC(); } }, [el("b", { text: String(i[1]) }), el("span", { text: i[2] })]));
    });
  }

  function visibles() {
    var t = q.toLowerCase().replace(/\s+/g, " ").trim(), d = t.replace(/\D/g, "");
    return D.choferes.filter(function (c) {
      if (filtro === "activos" && c.activo === false) return false;
      if (filtro === "off" && c.activo !== false) return false;
      if (filtro === "sinpin" && !sinPin(c)) return false;
      if (!t) return true;
      return (c.nombre || "").toLowerCase().indexOf(t) >= 0 || (c.placa || "").toLowerCase().indexOf(t) >= 0 || (d.length > 2 && String(c.telefono).indexOf(d) >= 0);
    });
  }

  function pintarC() {
    var ul = $("#lista-c"); ul.textContent = "";
    var lista = visibles();
    lista.forEach(function (c) {
      var off = c.activo === false;
      var flota = (D.flotas.filter(function (f) { return f.id === c.flota; })[0] || {}).nombre;
      var sw = el("label", { "class": "sw" }, [el("input", { type: "checkbox", role: "switch", "aria-label": "Activo: " + c.nombre }), el("i"), el("span", { text: off ? "Desactivado" : "Activo" })]);
      sw.firstChild.checked = !off;
      sw.firstChild.onchange = function (e) { estado(c, e.target.checked, e.target); };
      var tags = [];
      if (c.placa) tags.push(el("span", { "class": "placa", text: c.placa }));
      if (c.plan) tags.push(el("span", { "class": "chip", text: (PLAN[c.plan] || c.plan) + (c.pago === "anual" ? " anual" : "") }));
      if (sinPin(c)) tags.push(el("button", { "class": "sinpin", text: "Sin PIN: generar", onclick: function () { pin(c, true); } }));
      var menu = el("div", { "class": "menu" }, [
        el("button", { text: "Ver historial de trabajo", onclick: function () { abrirHist(c); } }),
        el("button", { text: "Generar PIN nuevo", onclick: function () { pin(c); } }),
        el("button", { text: "Copiar enlace de la tarjeta", onclick: function () { copiar(SITIO + "/t/" + c.id + "/", "Enlace de la tarjeta copiado."); } }),
        el("button", { text: "Copiar enlace del panel", onclick: function () { copiar(SITIO + "/chofer/" + c.id + "/", "Enlace del panel copiado."); } }),
        el("button", { "class": "peligro", text: "Borrar chofer", onclick: function () { borrar(c); } })
      ]);
      ul.appendChild(el("li", { "class": "chofer" + (off ? " off" : "") }, [
        el("div", { "class": "avatar", style: "--h:" + tono(c.id), "aria-hidden": "true", text: iniciales(c.nombre) }),
        el("div", {}, [el("h3", { text: c.nombre }), el("div", { "class": "sub", text: tel(c) + " · " + (flota || "Independiente") })]),
        sw,
        el("div", { "class": "tags" }, tags),
        el("div", { "class": "acc" }, [
          el("button", { text: "Editar", onclick: function () { abrirC(c); } }),
          el("details", { "class": "mas" }, [el("summary", { "aria-label": "Más acciones de " + c.nombre, text: "⋯" }), menu])
        ])
      ]));
    });
    if (!lista.length) {
      var hay = D.choferes.length > 0;
      ul.appendChild(el("li", { "class": "vacio" }, [
        el("p", { text: hay ? "Ningún chofer coincide con la búsqueda o el filtro." : "Todavía no hay choferes. Agrega al primero para generar su tarjeta." }),
        hay ? el("button", { text: "Quitar filtros", onclick: function () { filtro = "todos"; q = ""; $("#buscar").value = ""; pintarResumen(); pintarC(); } }) : el("button", { "class": "btn-main", text: "Nuevo chofer", onclick: function () { abrirC(null); } })
      ]));
    }
  }
  function pintarF() {
    var ul = $("#lista-f"); ul.textContent = "";
    D.flotas.forEach(function (f) {
      var n = D.choferes.filter(function (c) { return c.flota === f.id; }).length;
      ul.appendChild(el("li", { "class": "chofer" }, [
        el("div", { "class": "avatar", style: "--h:" + tono(f.id), "aria-hidden": "true", text: iniciales(f.nombre) }),
        el("div", {}, [el("h3", { text: f.nombre }), el("div", { "class": "sub", text: n + (n === 1 ? " chofer" : " choferes") + " · Dueño: " + (f.whatsappDueno || "usa el WhatsApp general") })]),
        el("span"),
        el("div", { "class": "acc" }, [
          el("button", { text: "Editar", onclick: function () { abrirF(f); } }),
          el("button", { "class": "peligro", text: "Borrar", onclick: function () { borrarF(f); } })
        ])
      ]));
    });
    if (!D.flotas.length) ul.appendChild(el("li", { "class": "vacio" }, [el("p", { text: "No hay flotas. Los choferes sin flota son independientes y usan el WhatsApp general." })]));
  }

  // ---- Acciones
  function estado(c, activar, caja) {
    if (!activar && !confirm("¿Desactivar a " + c.nombre + "?\nSu tarjeta mostrará un aviso, saldrá del directorio y su PIN dejará de funcionar.")) { caja.checked = true; return; }
    caja.disabled = true;
    api("chofer/estado", { id: c.id, activo: activar }).then(function (r) {
      D.choferes = r.choferes; if (!activar) D.conPin = D.conPin.filter(function (x) { return x !== c.id; });
      pintar(); toast(activar ? c.nombre + " está activo. Genera un PIN nuevo para que pueda iniciar viajes. " : c.nombre + " quedó desactivado. " + PUB);
    }).catch(function (e) { toast(e.message, true); pintar(); });
  }
  function borrar(c) {
    if (!confirm("¿Borrar a " + c.nombre + " definitivamente?\nSu tarjeta y su QR dejarán de existir. Para ocultarlo sin perder sus datos, usa el interruptor Activo.")) return;
    api("chofer/borrar", { id: c.id }).then(function (r) { D.choferes = r.choferes; D.conPin = D.conPin.filter(function (x) { return x !== c.id; }); pintar(); toast(c.nombre + " se borró. " + PUB); })
      .catch(function (e) { toast(e.message, true); });
  }
  function pin(c, directo) {
    if (!directo && !confirm("¿Generar un PIN nuevo para " + c.nombre + "? El anterior dejará de servir.")) return;
    api("pin", { id: c.id }).then(function (r) { if (D.conPin.indexOf(c.id) < 0) D.conPin.push(c.id); pintar(); mostrarPin(c, r.pin); }).catch(function (e) { toast(e.message, true); });
  }
  function mostrarPin(c, p) {
    $("#pin-quien").textContent = c.nombre; $("#pin-val").textContent = p;
    var d = String(c.telefono || "").replace(/\D/g, "").slice(-10);
    var txt = "Hola " + c.nombre.split(" ")[0] + ", tu PIN de REXI es " + p + ". Tu panel: " + SITIO + "/chofer/" + c.id + "/";
    var wa = $("#pin-wa"); wa.hidden = d.length !== 10; wa.href = "https://wa.me/52" + d + "?text=" + encodeURIComponent(txt);
    $("#dlg-pin").showModal();
  }
  $("#pin-ok").onclick = function () { $("#pin-val").textContent = ""; $("#pin-wa").href = "#"; $("#dlg-pin").close(); };
  $("#pin-copiar").onclick = function () { copiar($("#pin-val").textContent, "PIN copiado."); };

  // ---- Formulario de chofer
  function filaSv(s) {
    function mover(d) { var n = d < 0 ? row.previousElementSibling : row.nextElementSibling; if (!n) return; if (d < 0) n.before(row); else n.after(row); pintarSv(); }
    var row = el("div", { "class": "sv" }, [
      el("div", { "class": "sv-cab" }, [
        el("b", { "class": "sv-t", text: s.nombre || "Servicio nuevo" }),
        el("div", { "class": "fila-btn" }, [
          el("button", { type: "button", "class": "ghost", "aria-label": "Subir servicio", text: "↑", onclick: function () { mover(-1); } }),
          el("button", { type: "button", "class": "ghost", "aria-label": "Bajar servicio", text: "↓", onclick: function () { mover(1); } }),
          el("button", { type: "button", "class": "peligro ghost", text: "Quitar", onclick: function () { row.remove(); pintarSv(); } })
        ])
      ]),
      el("div", { "class": "grid" }, [
        el("label", { text: "Icono" }, [el("input", { "data-k": "icono", maxlength: "8", value: s.icono || "🚖" })]),
        el("label", { text: "Nombre del servicio" }, [el("input", { "data-k": "nombre", maxlength: "60", value: s.nombre || "" })])
      ]),
      el("label", { text: "Descripción en la tarjeta" }, [el("input", { "data-k": "descripcion", maxlength: "160", value: s.descripcion || "" })]),
      el("label", { text: "Mensaje de WhatsApp" }, [el("input", { "data-k": "mensaje", maxlength: "200", value: s.mensaje || "" })]),
      el("label", { text: "Texto del botón" }, [el("input", { "data-k": "boton", maxlength: "24", value: s.boton || "", placeholder: "Pedir por WhatsApp" })])
    ]);
    row.dataset.color = s.color || "";
    row.querySelector('[data-k="nombre"]').addEventListener("input", function (e) { row.querySelector(".sv-t").textContent = e.target.value || "Servicio nuevo"; });
    return row;
  }
  function pintarSv() {
    var n = $("#servicios").children.length;
    $("#sv-vacio").hidden = n > 0; $("#sv-cuenta").textContent = n + " de " + MAX_SV;
  }
  function agregarSv(s) {
    if ($("#servicios").children.length >= MAX_SV) { toast("Máximo " + MAX_SV + " servicios por tarjeta.", true); return false; }
    $("#servicios").appendChild(filaSv(s)); pintarSv(); return true;
  }
  function nombresSv() { return [].map.call($("#servicios").querySelectorAll('[data-k="nombre"]'), function (i) { return i.value.trim().toLowerCase(); }); }

  // ---- Zonas de cobertura
  function pintarCob() {
    var c = $("#cob-chips"); c.textContent = "";
    cobertura.forEach(function (z, i) { c.appendChild(el("button", { type: "button", "class": "chip-on", "aria-label": "Quitar " + z, text: z + " ✕", onclick: function () { cobertura.splice(i, 1); pintarCob(); } })); });
    if (!cobertura.length) c.appendChild(el("span", { "class": "ayuda", text: "Sin zonas: la sección no se muestra en la tarjeta." }));
    var ciudad = ciudadSel(), sug = COB_SUG.concat(ciudad ? [ciudad.corto] : []).concat(COB_BASE);
    var lo = cobertura.map(function (x) { return x.toLowerCase(); }), vistos = {};
    var sg = $("#cob-sug"); sg.textContent = "";
    sug.forEach(function (z) { var k = z.toLowerCase(); if (lo.indexOf(k) >= 0 || vistos[k]) return; vistos[k] = 1; sg.appendChild(el("button", { type: "button", text: "+ " + z, onclick: function () { addCob(z); } })); });
  }
  function addCob(z) {
    z = (z || "").trim(); if (!z) return;
    if (cobertura.some(function (x) { return x.toLowerCase() === z.toLowerCase(); })) return;
    if (cobertura.length >= MAX_COB) { toast("Máximo " + MAX_COB + " zonas.", true); return; }
    cobertura.push(z.slice(0, 40)); pintarCob();
  }
  function ciudadSel() { var id = $("#form-c").ciudad.value; return CAT.ciudades.filter(function (c) { return c.id === id; })[0] || null; }

  // ---- Catálogo
  function rellenar(t, ciudad, lugares) { return t.replace(/\{ciudad\}/g, ciudad ? ciudad.corto : "tu ciudad").replace(/\{lugares\}/g, lugares || "").replace(/\s+/g, " ").replace(/\.\./g, ".").trim(); }
  function lista(l) { var a = l.slice(0, 4); var t = a.length > 1 ? a.slice(0, -1).join(", ") + " y " + a[a.length - 1] : a[0] || ""; return t + (l.length > 4 ? " y más" : "") + "."; }
  function itemsCat(ciudad) {
    var out = [];
    CAT.rubros.forEach(function (r) {
      var lug = ciudad && ciudad.lugares[r.id] || [];
      var boton = BOTON[r.id] || "Cotizar por WhatsApp";
      if (r.categoria && !lug.length) return;
      out.push({ grupo: r.categoria ? "En " + ciudad.corto : "Servicios generales", s: { nombre: r.nombre, icono: r.icono, descripcion: rellenar(r.plantilla, ciudad, lista(lug)), mensaje: rellenar(r.mensaje, ciudad), boton: boton }, lugares: lug.map(function (l) { return { nombre: l, icono: r.icono, descripcion: r.nombre, mensaje: "Hola, necesito un traslado a " + l + ".", boton: "Cotizar viaje" }; }) });
    });
    return out;
  }
  var catSel = [];
  function pintarCat() {
    var ciudad = CAT.ciudades.filter(function (c) { return c.id === $("#cat-ciudad").value; })[0] || null;
    var q = $("#cat-buscar").value.toLowerCase().trim(), ya = nombresSv(), box = $("#cat-lista"), ultimo = "";
    box.textContent = ""; catSel = [];
    function fila(s, extra) {
      var dup = ya.indexOf(s.nombre.toLowerCase()) >= 0, cb = el("input", { type: "checkbox" });
      cb.disabled = dup; cb.onchange = function () { var i = catSel.indexOf(s); if (cb.checked && i < 0) catSel.push(s); if (!cb.checked && i >= 0) catSel.splice(i, 1); $("#cat-cuenta").textContent = catSel.length ? catSel.length + " seleccionados" : ""; };
      return el("label", { "class": "cat-item" + (dup ? " ya" : "") }, [cb, el("span", { text: s.nombre + (dup ? " (ya está)" : "") }), el("small", { text: extra || s.descripcion })]);
    }
    itemsCat(ciudad).forEach(function (it) {
      var hit = !q || it.s.nombre.toLowerCase().indexOf(q) >= 0 || it.s.descripcion.toLowerCase().indexOf(q) >= 0;
      var lug = it.lugares.filter(function (l) { return !q || hit || l.nombre.toLowerCase().indexOf(q) >= 0; });
      if (!hit && !lug.length) return;
      if (it.grupo !== ultimo) { ultimo = it.grupo; box.appendChild(el("div", { "class": "cat-grupo", text: it.grupo })); }
      if (hit) box.appendChild(fila(it.s));
      if (lug.length) {
        var d = el("details", { "class": "lug" }, [el("summary", { text: "Lugares específicos (" + lug.length + ")" })]);
        if (q) d.open = true;
        lug.forEach(function (l) { d.appendChild(fila(l, "Servicio individual")); });
        box.appendChild(d);
      }
    });
    if (!box.children.length) box.appendChild(el("p", { "class": "ayuda", text: "Sin resultados. Prueba otra palabra o crea un servicio propio." }));
    $("#cat-cuenta").textContent = "";
  }
  function abrirCat() {
    var sel = $("#cat-ciudad"); sel.textContent = ""; sel.appendChild(el("option", { value: "", text: "Solo servicios generales" }));
    CAT.ciudades.forEach(function (c) { sel.appendChild(el("option", { value: c.id, text: c.corto + ", " + c.estado })); });
    sel.value = $("#form-c").ciudad.value || ""; $("#cat-buscar").value = ""; pintarCat(); $("#dlg-cat").showModal();
  }
  $("#del-cat").onclick = abrirCat;
  $("#cat-ciudad").onchange = pintarCat; $("#cat-buscar").addEventListener("input", pintarCat);
  $("#cerrar-cat").onclick = function () { $("#dlg-cat").close(); };
  $("#cat-ok").onclick = function () {
    var n = 0; catSel.forEach(function (s) { if (agregarSv(s)) n++; });
    $("#dlg-cat").close(); if (n) toast(n + (n === 1 ? " servicio agregado" : " servicios agregados") + ". Revisa los textos y pulsa Guardar.");
  };

  function abrirC(c) {
    editando = c; var f = $("#form-c"); f.reset(); $("#err-c").hidden = true;
    $("#dlg-c-t").textContent = c ? "Editar a " + c.nombre : "Nuevo chofer";
    $("#guardar-c").textContent = c ? "Guardar cambios" : "Crear chofer y generar PIN";
    var sel = f.flota; sel.textContent = ""; sel.appendChild(el("option", { value: "", text: "Independiente (sin flota)" }));
    D.flotas.forEach(function (x) { sel.appendChild(el("option", { value: x.id, text: x.nombre })); });
    var cs = f.ciudad; cs.textContent = ""; cs.appendChild(el("option", { value: "", text: "Sin ciudad (solo servicios generales)" }));
    CAT.ciudades.forEach(function (x) { cs.appendChild(el("option", { value: x.id, text: x.corto + ", " + x.estado })); });
    var v = c || { fechaAlta: new Date().toISOString().slice(0, 10), servicios: [] };
    CAMPOS.forEach(function (k) { f[k].value = v[k] || ""; });
    f.id.readOnly = !!c; urlId();
    $("#servicios").textContent = ""; (v.servicios || []).forEach(function (s) { $("#servicios").appendChild(filaSv(s)); }); pintarSv();
    cobertura = c ? (Array.isArray(c.cobertura) ? c.cobertura.slice() : COB_BASE.slice()) : []; pintarCob();
    $("#dlg-c").showModal();
  }
  function urlId() { $("#id-url").textContent = "Su tarjeta: " + SITIO + "/t/" + ($("#form-c").id.value || "…") + "/"; }
  $("#nuevo-c").onclick = function () { abrirC(null); };
  $("#mas-sv").onclick = function () { agregarSv({}); };
  $("#cob-add").onclick = function () { addCob($("#cob-nuevo").value); $("#cob-nuevo").value = ""; $("#cob-nuevo").focus(); };
  $("#cob-nuevo").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("#cob-add").click(); } });
  $("#form-c").ciudad.addEventListener("change", pintarCob);
  $("#cancel-c").onclick = $("#cerrar-c").onclick = function () { $("#dlg-c").close(); };
  $("#form-c").nombre.addEventListener("input", function (e) { if (!editando) { $("#form-c").id.value = slug(e.target.value); urlId(); } });
  $("#form-c").id.addEventListener("input", urlId);
  $("#form-c").addEventListener("submit", function (ev) {
    ev.preventDefault(); var f = ev.target, o = {};
    CAMPOS.forEach(function (k) { o[k] = f[k].value; });
    o.servicios = [].map.call($("#servicios").children, function (d) {
      var s = {}; [].forEach.call(d.querySelectorAll("[data-k]"), function (i) { s[i.dataset.k] = i.value; }); if (d.dataset.color) s.color = d.dataset.color; return s;
    });
    o.cobertura = cobertura.slice();
    var b = $("#guardar-c"), txt = b.textContent; b.disabled = true; b.textContent = "Guardando…";
    api("chofer", { nuevo: !editando, id: o.id, chofer: o }).then(function (r) {
      D.choferes = r.choferes; $("#dlg-c").close();
      if (r.pin) D.conPin.push(o.id);
      pintar();
      if (r.pin) mostrarPin({ nombre: o.nombre, telefono: o.telefono, id: o.id }, r.pin);
      toast((editando ? "Cambios guardados. " : o.nombre + " se agregó. ") + PUB);
    }).catch(function (e) { var p = $("#err-c"); p.textContent = e.message; p.hidden = false; p.scrollIntoView({ block: "nearest" }); })
      .then(function () { b.disabled = false; b.textContent = txt; });
  });

  // ---- Flotas
  function abrirF(f) {
    editF = f; var form = $("#form-f"); form.reset(); $("#err-f").hidden = true;
    ["nombre", "id", "whatsappDueno"].forEach(function (k) { form[k].value = f ? f[k] || "" : ""; });
    form.id.readOnly = !!f; $("#dlg-f").showModal();
  }
  $("#nueva-f").onclick = function () { abrirF(null); };
  $("#cancel-f").onclick = $("#cerrar-f").onclick = function () { $("#dlg-f").close(); };
  $("#form-f").nombre.addEventListener("input", function (e) { if (!editF) $("#form-f").id.value = slug(e.target.value); });
  $("#form-f").addEventListener("submit", function (ev) {
    ev.preventDefault(); var f = ev.target;
    api("flota", { flota: { id: f.id.value, nombre: f.nombre.value, whatsappDueno: f.whatsappDueno.value } })
      .then(function (r) { D.flotas = r.flotas; $("#dlg-f").close(); pintar(); toast("Flota guardada. " + PUB); })
      .catch(function (e) { var p = $("#err-f"); p.textContent = e.message; p.hidden = false; });
  });
  function borrarF(f) {
    if (!confirm("¿Borrar la flota " + f.nombre + "?")) return;
    api("flota/borrar", { id: f.id }).then(function (r) { D.flotas = r.flotas; pintar(); toast("Flota borrada. " + PUB); }).catch(function (e) { toast(e.message, true); });
  }

  // ---- Entrada, pestañas y búsqueda
  // ---- Paquetes de venta (los precios viven en src/data/planes.json)
  function pesos(n) { return "$" + Number(n || 0).toLocaleString("es-MX"); }
  function pintarP() {
    var P = D.planes || { oferta: {}, paquetes: [] };
    var o = P.oferta || {};
    $("#oferta-p").textContent = "Oferta: " + (o.titulo || "sin título") + " | " + (o.activa ? "activa" : "apagada") + " | cupo " + (o.cupo || 0) + (o.hasta ? " | hasta " + o.hasta : " | sin límite");
    var ul = $("#lista-p"); ul.textContent = "";
    (P.paquetes || []).forEach(function (p) {
      ul.appendChild(el("li", { "class": "chofer" }, [
        el("div", { "class": "avatar", style: "--h:" + tono(p.id), "aria-hidden": "true", text: (p.nombre || "?")[0] }),
        el("div", {}, [
          el("h3", { text: p.nombre + (p.destacado ? " · " + (p.etiqueta || "destacado") : "") }),
          el("div", { "class": "sub", text: pesos(p.precioMensual) + (p.porChofer ? " por chofer" : "") + " · alta " + pesos(p.altaLanzamiento) + " · anual " + pesos(p.anual) }),
        ]),
        el("span"),
        el("div", { "class": "acc" }, [el("button", { text: "Editar", onclick: function () { abrirP(p); } })]),
      ]));
    });
    if (!(P.paquetes || []).length) ul.appendChild(el("li", { "class": "vacio" }, [el("p", { text: "El Worker todavía no entrega los paquetes. Falta desplegar api/." })]));
  }

  function abrirP(p) {
    editP = p; var f = $("#form-p"); f.reset(); $("#err-p").hidden = true;
    f.nombre.value = p.nombre || ""; f.etiqueta.value = p.etiqueta || ""; f.resumen.value = p.resumen || "";
    ["precioMensual", "alta", "altaLanzamiento", "anual", "renovacion"].forEach(function (k) { f[k].value = p[k]; });
    f.anualPct.value = p.anualPct == null ? "" : p.anualPct;
    f.porChofer.checked = !!p.porChofer; f.destacado.checked = !!p.destacado;
    f.caracteristicas.value = (p.caracteristicas || []).join("\n");
    $("#dlg-p").showModal();
  }
  $("#cancel-p").onclick = function () { $("#dlg-p").close(); };
  $("#form-p").addEventListener("submit", function (ev) {
    ev.preventDefault(); var f = ev.target; var b = f.querySelector("[type=submit]");
    var p = {
      id: editP.id, nombre: f.nombre.value.trim(), etiqueta: f.etiqueta.value.trim(), resumen: f.resumen.value.trim(),
      precioMensual: Number(f.precioMensual.value), alta: Number(f.alta.value), altaLanzamiento: Number(f.altaLanzamiento.value),
      anual: Number(f.anual.value), renovacion: Number(f.renovacion.value),
      anualPct: f.anualPct.value === "" ? null : Number(f.anualPct.value),
      porChofer: f.porChofer.checked, destacado: f.destacado.checked,
      caracteristicas: f.caracteristicas.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean),
    };
    var nuevo = JSON.parse(JSON.stringify(D.planes || { oferta: {}, paquetes: [] }));
    nuevo.paquetes = nuevo.paquetes.map(function (x) { return x.id === p.id ? p : x; });
    b.disabled = true;
    api("planes", nuevo).then(function (r) { D.planes = r.planes; $("#dlg-p").close(); pintarP(); toast("Paquete guardado. " + PUB); })
      .catch(function (e) { var q = $("#err-p"); q.textContent = e.message; q.hidden = false; })
      .then(function () { b.disabled = false; });
  });

  function abrirOf() {
    var o = (D.planes && D.planes.oferta) || {}; var f = $("#form-of"); f.reset(); $("#err-of").hidden = true;
    f.titulo.value = o.titulo || ""; f.nota.value = o.nota || ""; f.activa.checked = !!o.activa;
    f.cupo.value = o.cupo == null ? 0 : o.cupo; f.hasta.value = o.hasta || "";
    $("#dlg-of").showModal();
  }
  $("#editar-of").onclick = abrirOf;
  $("#cancel-of").onclick = function () { $("#dlg-of").close(); };
  $("#form-of").addEventListener("submit", function (ev) {
    ev.preventDefault(); var f = ev.target; var b = f.querySelector("[type=submit]");
    var nuevo = JSON.parse(JSON.stringify(D.planes || { oferta: {}, paquetes: [] }));
    nuevo.oferta = { titulo: f.titulo.value.trim(), activa: f.activa.checked, cupo: Number(f.cupo.value), hasta: f.hasta.value.trim(), nota: f.nota.value.trim() };
    b.disabled = true;
    api("planes", nuevo).then(function (r) { D.planes = r.planes; $("#dlg-of").close(); pintarP(); toast("Oferta guardada. " + PUB); })
      .catch(function (e) { var q = $("#err-of"); q.textContent = e.message; q.hidden = false; })
      .then(function () { b.disabled = false; });
  });

  // ---- Invitaciones: enlace de un solo uso para que el chofer se registre solo
  function enlaceInv(t) { return SITIO + "/registro/?t=" + t; }
  function fechaCorta(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }); }
  function diasInv(iso) { var ms = Date.parse(iso) - Date.now(); return isNaN(ms) ? null : Math.ceil(ms / 86400000); }
  function telBonito(t) { t = String(t || ""); return t.length === 10 ? t.slice(0, 3) + " " + t.slice(3, 6) + " " + t.slice(6) : t; }
  function mensajeInv(t, v) {
    return "Hola, soy de REXI Movilidad 🚕 Te invito a manejar con nosotros.\n\n" +
      "Regístrate aquí en 2 minutos: " + enlaceInv(v.token) + "\n\n" +
      "Es tu enlace personal, sirve una sola vez" + (v.expira ? " y vence el " + fechaCorta(v.expira) : "") +
      ". Al terminar te damos tu PIN y tu tarjeta digital.";
  }
  function waInv(t, v) { return "https://wa.me/52" + t + "?text=" + encodeURIComponent(mensajeInv(t, v)); }

  function pintarI() {
    var lista = D.invitaciones || [], ul = $("#lista-i");
    ul.textContent = "";
    $("#inv-cuenta").textContent = lista.length ? lista.length + (lista.length === 1 ? " activo" : " activos") : "";
    $("#inv-cuenta").hidden = !lista.length;
    lista.forEach(function (v) {
      var d = diasInv(v.expira), vencido = d !== null && d <= 0;
      var plan = v.plan ? (PLAN[v.plan] || v.plan) : "sin plan";
      var sub = plan + " · " + (vencido ? "venció el " + fechaCorta(v.expira) + ". Crea uno nuevo." :
        (d === null ? "sin caducidad" : "vence el " + fechaCorta(v.expira) + " · " + (d === 1 ? "queda 1 día" : "quedan " + d + " días")));
      ul.appendChild(el("li", { "class": "chofer inv" }, [
        el("div", { "class": "avatar", style: "--h:" + tono(v.token), "aria-hidden": "true", text: "🔗" }),
        el("div", {}, [el("h3", { "class": "inv-tel", text: telBonito(v.telefono) }), el("div", { "class": "sub" + (vencido ? " venc" : ""), text: sub })]),
        el("span"),
        el("div", { "class": "acc" }, [
          el("button", { text: "Copiar enlace", onclick: function () { copiar(enlaceInv(v.token), "Enlace copiado. Pégalo en WhatsApp."); } }),
          el("a", { "class": "btn-wa", href: waInv(v.telefono, v), target: "_blank", rel: "noopener", text: "Enviar por WhatsApp" }),
          el("button", { "class": "ghost peligro", text: "Cancelar enlace", onclick: function () { borrarInv(v); } })
        ])
      ]));
    });
    if (!lista.length) ul.appendChild(el("li", { "class": "vacio" }, [
      el("p", { text: "No hay enlaces activos. Escribe arriba el celular de un chofer para invitarlo." })
    ]));
  }

  function crearInv() {
    var tels = $("#inv-tels").value.split(/[\n,;]+/).map(function (s) { return s.replace(/\D/g, "").slice(-10); })
      .filter(function (t, i, a) { return t.length === 10 && a.indexOf(t) === i; });
    var err = $("#err-inv"), ok = $("#ok-inv");
    err.hidden = true; ok.hidden = true;
    if (!tels.length) { err.textContent = "Escribe al menos un celular de 10 dígitos."; err.hidden = false; return; }
    if (tels.length > 20) { err.textContent = "Máximo 20 celulares por vez."; err.hidden = false; return; }
    var b = $("#inv-crear"); b.disabled = true;
    api("invitar", { telefonos: tels, dias: Number($("#inv-dias").value) || 7, plan: $("#inv-plan").value }).then(function (r) {
      var nuevos = r.creadas || [];
      var tokens = nuevos.map(function (x) { return x.token; });
      D.invitaciones = nuevos.concat((D.invitaciones || []).filter(function (x) { return tokens.indexOf(x.token) < 0; }));
      pintarI();
      $("#inv-tels").value = (r.errores || []).map(function (e) { return e.telefono; }).join("\n");
      var partes = [], n = (r.creadas || []).length;
      if (n) partes.push(n === 1 ? "Enlace creado. Cópialo o envíalo por WhatsApp." : n + " enlaces creados. Envía cada uno a su chofer.");
      (r.errores || []).forEach(function (e) { partes.push(telBonito(e.telefono) + ": " + e.error); });
      ok.textContent = partes.join(" ");
      ok.hidden = false;
    }).catch(function (e) { err.textContent = e.message; err.hidden = false; })
      .then(function () { b.disabled = false; });
  }

  function borrarInv(v) {
    if (!confirm("¿Cancelar el enlace de " + telBonito(v.telefono) + "?\nSi ya lo enviaste, dejará de funcionar.")) return;
    api("invitar/borrar", { token: v.token }).then(function () {
      D.invitaciones = (D.invitaciones || []).filter(function (x) { return x.token !== v.token; });
      pintarI(); toast("Enlace cancelado.");
    }).catch(function (e) { toast(e.message, true); });
  }

  $("#inv-crear").onclick = crearInv;
  $("#invitar-c").onclick = function () { tab("i"); $("#inv-tels").focus(); };
  $("#actualizar").onclick = function () {
    this.disabled = true;
    cargar().then(function () { toast("Datos actualizados."); }).catch(function (e) { toast(e.message, true); })
      .then(function () { $("#actualizar").disabled = false; });
  };

  // ---- Mensajes a los choferes (se guardan en la nube y se avisan por WhatsApp)
  var PLANTILLAS = {
    operativo: "Hola, mañana hay operativo en el centro. Evita la zona y avisa si tienes un servicio programado.",
    turno: "Hola, necesitamos cambiar tu turno. Responde este mensaje para confirmar el horario nuevo.",
    pago: "Hola, recuerda que tu pago de la semana ya está disponible. Revisa tu panel o escribe si tienes alguna duda.",
    tarjeta: "Hola, tu tarjeta digital de REXI ya está lista. Compártela con tus pasajeros y sigue recibiendo servicios.",
    mantenimiento: "Hola, recuerda revisar tu unidad antes de salir: llantas, luces y documentos en orden. Gracias por cuidar el servicio."
  };
  var resetToken = "";
  function buscar(id) { return (D && D.choferes || []).filter(function (c) { return c.id === id; })[0] || null; }
  function fechaHora(iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? "" : d.toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }
  function waMsg(c, m) {
    var t = String(c.telefono || "").replace(/\D/g, "").slice(-10);
    return "https://wa.me/52" + t + "?text=" + encodeURIComponent("Aviso de REXI Movilidad:\n\n" + m.texto);
  }

  function pintarM() {
    var sel = $("#msg-para");
    if (!sel) return;
    var act = (D.choferes || []).filter(function (c) { return c.activo !== false; });
    var cur = sel.value;
    sel.textContent = "";
    sel.appendChild(el("option", { value: "todos", text: "Todos los choferes activos (" + act.length + ")" }));
    act.forEach(function (c) { sel.appendChild(el("option", { value: c.id, text: c.nombre })); });
    if ([].some.call(sel.options, function (o) { return o.value === cur; })) sel.value = cur;

    var ul = $("#lista-m"); ul.textContent = "";
    var lista = D.mensajes || [];
    $("#msg-cuenta-h").textContent = lista.length ? lista.length + (lista.length === 1 ? " aviso" : " avisos") : "";
    $("#msg-cuenta-h").hidden = !lista.length;
    lista.forEach(function (m) {
      var ids = m.destinatarios || [];
      var nombres = ids.map(function (id) { var c = buscar(id); return c ? c.nombre : id; });
      var quienes = nombres.length === 1 ? nombres[0] : nombres.length + " choferes";
      var det = el("details", {}, [el("summary", { text: "Enviar por WhatsApp" })]);
      var box = el("div");
      ids.forEach(function (id) {
        var c = buscar(id);
        if (!c) return;
        box.appendChild(el("a", { "class": "btn-wa", href: waMsg(c, m), target: "_blank", rel: "noopener", text: c.nombre.split(" ")[0] }));
      });
      det.appendChild(box);
      ul.appendChild(el("li", { "class": "msg-item" }, [
        el("p", { "class": "msg-txt", text: m.texto }),
        el("div", { "class": "sub", text: fechaHora(m.creado) + " · " + quienes }),
        el("div", { "class": "acc" }, [det, el("button", { "class": "ghost peligro", text: "Borrar", onclick: function () { borrarMsg(m); } })])
      ]));
    });
    if (!lista.length) ul.appendChild(el("li", { "class": "vacio" }, [
      el("p", { text: "Todavía no has enviado avisos. Escribe uno arriba y guárdalo." })
    ]));
  }

  function guardarMsg() {
    var texto = $("#msg-texto").value.trim();
    var err = $("#err-msg"), ok = $("#ok-msg");
    err.hidden = true; ok.hidden = true; $("#msg-envio").hidden = true;
    if (!texto) { err.textContent = "Escribe el mensaje."; err.hidden = false; return; }
    var para = $("#msg-para").value;
    var b = $("#msg-guardar"); b.disabled = true;
    api("mensaje", { texto: texto, ids: para === "todos" ? "todos" : [para], plantilla: $("#msg-plantilla").value }).then(function (r) {
      D.mensajes = [r.mensaje].concat((D.mensajes || []).filter(function (x) { return x.id !== r.mensaje.id; }));
      pintarM();
      var ids = r.mensaje.destinatarios || [];
      var caja = $("#msg-envio-lista"); caja.textContent = "";
      ids.forEach(function (id) {
        var c = buscar(id);
        if (!c) return;
        caja.appendChild(el("a", { "class": "btn-wa", href: waMsg(c, r.mensaje), target: "_blank", rel: "noopener", text: "WhatsApp a " + c.nombre.split(" ")[0] }));
      });
      $("#msg-envio").hidden = false;
      $("#msg-texto").value = ""; $("#msg-plantilla").value = ""; $("#msg-cuenta").textContent = "0";
      var uno = ids.length === 1 ? buscar(ids[0]) : null;
      ok.textContent = uno ? "Aviso guardado para " + uno.nombre + "." : "Aviso guardado para " + ids.length + " choferes.";
      ok.hidden = false;
    }).catch(function (e) { err.textContent = e.message; err.hidden = false; })
      .then(function () { b.disabled = false; });
  }

  function borrarMsg(m) {
    if (!confirm("¿Borrar este aviso? Dejará de verse en el panel de los choferes.")) return;
    api("mensaje/borrar", { id: m.id }).then(function () {
      D.mensajes = (D.mensajes || []).filter(function (x) { return x.id !== m.id; });
      pintarM(); toast("Aviso borrado.");
    }).catch(function (e) { toast(e.message, true); });
  }

  $("#msg-guardar").onclick = guardarMsg;
  $("#msg-texto").addEventListener("input", function () { $("#msg-cuenta").textContent = this.value.length; });
  $("#msg-plantilla").onchange = function () {
    var t = PLANTILLAS[this.value];
    if (t) { $("#msg-texto").value = t; $("#msg-texto").dispatchEvent(new Event("input")); }
    $("#msg-texto").focus();
  };

  // ---- Historial de trabajo del chofer (viajes terminados)
  function fechaHist(ms) {
    var d = new Date(ms);
    return isNaN(d.getTime()) ? "" : d.toLocaleString("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }
  function durHist(seg) {
    seg = Math.max(0, Math.round(seg || 0));
    var h = Math.floor(seg / 3600), m = Math.round((seg % 3600) / 60);
    if (h) return h + " h " + (m < 10 ? "0" : "") + m + " min";
    return m < 1 ? "menos de 1 min" : m + " min";
  }
  function inicioDelDia(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function pintarHist(l) {
    var ahora = Date.now(), hoy = inicioDelDia(ahora), semana = hoy - 6 * 86400000, mes = new Date(ahora); mes.setDate(1); mes.setHours(0, 0, 0, 0);
    function suma(desde) {
      var n = 0, km = 0;
      l.forEach(function (v) { if ((v.inicio || 0) >= desde) { n++; km += Number(v.km) || 0; } });
      return { n: n, km: km };
    }
    var res = $("#hist-resumen"); res.textContent = ""; res.hidden = false;
    [["Hoy", suma(hoy)], ["7 días", suma(semana)], ["Este mes", suma(mes.getTime())], ["Total", suma(0)]].forEach(function (g) {
      res.appendChild(el("div", {}, [
        el("b", { text: g[1].n + (g[1].n === 1 ? " viaje" : " viajes") }),
        el("span", { text: g[0] + " · " + g[1].km.toFixed(1) + " km" })
      ]));
    });
    var ul = $("#hist-lista"); ul.textContent = "";
    l.slice(0, 40).forEach(function (v) {
      var extra = durHist(v.seg) + " · " + (Number(v.km) || 0).toFixed(1) + " km" + (v.unidad ? " · " + v.unidad : "") + (v.placa ? " · " + v.placa : "");
      var li = el("li", {}, [el("b", { text: fechaHist(v.inicio) }), el("small", { text: extra })]);
      if (v.estado === "auto") li.appendChild(el("small", { "class": "auto", text: "Sin cerrar: se cerró automáticamente." }));
      ul.appendChild(li);
    });
  }
  function abrirHist(c) {
    $("#hist-t").textContent = "Historial de " + c.nombre;
    $("#hist-sub").textContent = "Viajes terminados, con duración y distancia. Se guardan los últimos 100.";
    $("#hist-resumen").hidden = true; $("#hist-lista").textContent = ""; $("#hist-msg").textContent = "Cargando…";
    $("#dlg-hist").showModal();
    api("historial?id=" + encodeURIComponent(c.id)).then(function (r) {
      var l = r.viajes || [];
      if (!l.length) { $("#hist-msg").textContent = "Todavía no tiene viajes terminados."; return; }
      $("#hist-msg").textContent = l.length === 1 ? "1 viaje registrado" : l.length + " viajes registrados";
      pintarHist(l);
    }).catch(function (e) { $("#hist-msg").textContent = e.message; });
  }
  $("#cerrar-hist").onclick = function () { $("#dlg-hist").close(); };

  // ---- Recuperar y cambiar la contraseña del administrador
  $("#olvide").onclick = function () { $("#rec-msg").textContent = ""; $("#dlg-rec").showModal(); };
  $("#cerrar-rec").onclick = function () { $("#dlg-rec").close(); };
  $("#rec-enviar").onclick = function () {
    var b = this, msg = $("#rec-msg");
    b.disabled = true; msg.textContent = "Enviando…";
    api("recuperar", { email: $("#rec-email").value.trim() }).then(function () {
      msg.textContent = "Listo. Revisa tu correo (y la carpeta de spam). El enlace vale 30 minutos.";
    }).catch(function (e) { msg.textContent = e.message; })
      .then(function () { b.disabled = false; });
  };
  $("#cerrar-reset").onclick = function () { $("#dlg-reset").close(); };
  $("#form-reset").addEventListener("submit", function (e) {
    e.preventDefault();
    var v1 = $("#reset-1").value, v2 = $("#reset-2").value, msg = $("#reset-msg");
    if (v1.length < 10) { msg.textContent = "Usa al menos 10 caracteres."; return; }
    if (v1 !== v2) { msg.textContent = "Las contraseñas no coinciden."; return; }
    var b = this.querySelector('button[type="submit"]'); b.disabled = true; msg.textContent = "Guardando…";
    api("recuperar/canjear", { token: resetToken, nueva: v1 }).then(function () {
      resetToken = "";
      msg.textContent = "Contraseña guardada. Ya puedes entrar con la nueva.";
      $("#form-reset").reset();
      setTimeout(function () { $("#dlg-reset").close(); $("#clave").value = ""; $("#clave").focus(); }, 1400);
    }).catch(function (er) { msg.textContent = er.message; })
      .then(function () { b.disabled = false; });
  });
  $("#clave-btn").onclick = function () { $("#form-clave").reset(); $("#clave-msg").textContent = ""; $("#dlg-clave").showModal(); };
  $("#cerrar-clave").onclick = function () { $("#dlg-clave").close(); };
  $("#form-clave").addEventListener("submit", function (e) {
    e.preventDefault();
    var actual = $("#clave-actual").value, nueva = $("#clave-nueva").value, msg = $("#clave-msg");
    if (nueva.length < 10) { msg.textContent = "Usa al menos 10 caracteres."; return; }
    var b = this.querySelector('button[type="submit"]'); b.disabled = true; msg.textContent = "Guardando…";
    api("clave", { actual: actual, nueva: nueva }).then(function () {
      clave = nueva; try { sessionStorage.setItem("rexi-admin", clave); } catch (e) {}
      msg.textContent = "Contraseña actualizada. Guárdala en un lugar seguro.";
      $("#form-clave").reset();
      setTimeout(function () { $("#dlg-clave").close(); }, 1400);
    }).catch(function (er) { msg.textContent = er.message; })
      .then(function () { b.disabled = false; });
  });

  // Enlace de recuperación: /admin/?reset=<token>
  (function () {
    var m = /[?&]reset=([a-f0-9]{32})/.exec(location.search);
    if (!m) return;
    resetToken = m[1];
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
    $("#dlg-reset").showModal();
  })();

  $("#login").addEventListener("submit", function (e) {
    e.preventDefault(); clave = $("#clave").value; $("#err-login").hidden = true;
    cargar().catch(function (er) { clave = ""; var p = $("#err-login"); p.textContent = er.message; p.hidden = false; });
  });
  $("#salir").onclick = function () { try { sessionStorage.removeItem("rexi-admin"); } catch (e) {} location.reload(); };
  function tab(id) {
    ["c", "f", "p", "i", "m"].forEach(function (k) {
      $("#sec-" + k).hidden = k !== id;
      $("#tab-" + k).setAttribute("aria-selected", String(k === id));
    });
  }
  $("#tab-c").onclick = function () { tab("c"); }; $("#tab-f").onclick = function () { tab("f"); }; $("#tab-p").onclick = function () { tab("p"); }; $("#tab-i").onclick = function () { tab("i"); }; $("#tab-m").onclick = function () { tab("m"); };
  $("#buscar").addEventListener("input", function (e) { q = e.target.value; pintarC(); });
  document.addEventListener("click", function (e) { [].forEach.call(document.querySelectorAll("details.mas[open]"), function (d) { if (!d.contains(e.target)) d.open = false; }); });
  if (clave) cargar().catch(function () { clave = ""; });
})();
