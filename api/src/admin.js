// Editor en línea de choferes y flotas (/api/admin/*).
// Los datos viven en GitHub (src/data/choferes.json y flotas.json): cada cambio es un commit,
// Cloudflare Pages reconstruye el sitio solo (~1-2 min) y queda historial para deshacer.
// Los PIN viven en KV (nunca en GitHub). Secretos del Worker:
//   ADMIN_PASSWORD  contraseña del editor
//   GITHUB_TOKEN    token fine-grained con permiso Contents: Read and write sobre el repo
// Variable opcional: GITHUB_REPO (por defecto 1booksexpert/rexi-movility), GITHUB_BRANCH (main).

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PLANES = ["", "tarjeta", "pro", "flota"];
const PAGOS = ["", "mensual", "anual"];
const CAMPOS = ["nombre", "telefono", "titulo", "zona", "placa", "unidad", "plan", "pago", "referido", "flota", "fechaAlta", "ciudad"];
const MAX_SERVICIOS = 16, MAX_COBERTURA = 14;
const PL_JSON = "src/data/planes.json";
const NUM = (v) => typeof v === "number" && Number.isFinite(v);
const LIM = { precioMensual: 50000, alta: 100000, altaLanzamiento: 100000, anual: 100000, renovacion: 100000 };

class Err extends Error {
  constructor(mensaje, status = 400) { super(mensaje); this.status = status; }
}

const dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
const enc = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

async function motivo(r, info) {
  let t = "";
  try { t = await r.text(); } catch {}
  let m = t;
  try { m = JSON.parse(t).message || t; } catch {}
  return `${String(m || r.statusText || "sin detalle").slice(0, 200)} [${info}]`;
}

function gh(env) {
  const repo = env.GITHUB_REPO || "1booksexpert/rexi-movility";
  const rama = env.GITHUB_BRANCH || "main";
  if (!env.GITHUB_TOKEN) throw new Err("Falta el secreto GITHUB_TOKEN en el Worker.", 503);
  const h = {
    authorization: `Bearer ${String(env.GITHUB_TOKEN).trim()}`,
    accept: "application/vnd.github+json",
    "user-agent": "rexi-admin",
    "x-github-api-version": "2022-11-28",
  };
  const tk = String(env.GITHUB_TOKEN).trim();
  const info = `token de ${tk.length} caracteres que empieza con "${tk.slice(0, 4)}", repo ${repo.trim()}, rama ${rama}`;
  const base = `https://api.github.com/repos/${repo.trim()}/contents/`;
  return {
    async leer(ruta) {
      const r = await fetch(`${base}${ruta}?ref=${rama}`, { headers: h });
      if (!r.ok) throw new Err(`No pude leer ${ruta} de GitHub (${r.status}): ${await motivo(r, info)}`, 502);
      const j = await r.json();
      return { datos: JSON.parse(dec(j.content)), sha: j.sha };
    },
    async guardar(ruta, datos, sha, mensaje) {
      const r = await fetch(base + ruta, {
        method: "PUT",
        headers: { ...h, "content-type": "application/json" },
        body: JSON.stringify({ message: mensaje, content: enc(JSON.stringify(datos, null, 2) + "\n"), sha, branch: rama }),
      });
      if (r.status === 409 || r.status === 422) throw new Err("conflicto", 409);
      if (!r.ok) throw new Err(`GitHub rechazó el cambio (${r.status}): ${await motivo(r, info)}`, 502);
    },
  };
}

// Lee, aplica el cambio, valida TODO y guarda. Reintenta una vez si alguien guardó al mismo tiempo.
async function modificar(env, ruta, mensaje, cambio, validar) {
  const g = gh(env);
  for (let i = 0; i < 2; i++) {
    const { datos, sha } = await g.leer(ruta);
    const nuevo = cambio(datos);
    validar(nuevo);
    try { await g.guardar(ruta, nuevo, sha, mensaje); return nuevo; }
    catch (e) { if (!(e instanceof Err) || e.message !== "conflicto" || i) throw e.message === "conflicto" ? new Err("Se guardó otro cambio al mismo tiempo. Intenta de nuevo.", 409) : e; }
  }
}

const limpio = (v, n) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, n);
const tel10 = (v) => String(v ?? "").replace(/\D/g, "").slice(-10);

function validarChoferes(lista, flotas) {
  const ids = new Set();
  lista.forEach((c) => {
    const e = `"${c.id}"`;
    if (!ID_RE.test(c.id || "")) throw new Err(`${e}: el id debe ir en minúsculas, sin acentos ni espacios.`);
    if (ids.has(c.id)) throw new Err(`${e}: el id ya existe.`);
    ids.add(c.id);
    if (!c.nombre) throw new Err(`${e}: falta el nombre.`);
    if (String(c.telefono || "").replace(/\D/g, "").slice(-10).length !== 10) throw new Err(`${e}: el teléfono debe tener 10 dígitos.`);
    if (c.flota && !flotas.some((f) => f.id === c.flota)) throw new Err(`${e}: la flota "${c.flota}" no existe.`);
    if (!Array.isArray(c.servicios)) throw new Err(`${e}: los servicios deben ser una lista.`);
  });
}

function limpiarServicios(arr) {
  if (!Array.isArray(arr)) return null;
  if (arr.length > MAX_SERVICIOS) throw new Err(`Máximo ${MAX_SERVICIOS} servicios por tarjeta.`);
  return arr.map((s) => {
    const nombre = limpio(s.nombre, 60);
    if (!nombre) throw new Err("Cada servicio necesita nombre.");
    const o = { nombre, icono: limpio(s.icono, 8) || "🚖", color: limpio(s.color, 10), descripcion: limpio(s.descripcion, 160), mensaje: limpio(s.mensaje, 200), boton: limpio(s.boton, 24) };
    for (const k of ["color", "mensaje", "boton"]) if (!o[k]) delete o[k];
    return o;
  });
}

function limpiarCobertura(arr) {
  if (!Array.isArray(arr)) return null;
  const vistos = new Set(), out = [];
  for (const z of arr) {
    const t = limpio(z, 40), k = t.toLowerCase();
    if (t && !vistos.has(k)) { vistos.add(k); out.push(t); }
  }
  if (out.length > MAX_COBERTURA) throw new Err(`Máximo ${MAX_COBERTURA} zonas de cobertura.`);
  return out;
}

function normalizarChofer(b, previo) {
  const c = { ...(previo || {}) };
  for (const k of CAMPOS) if (k in b) c[k] = limpio(b[k], k === "unidad" ? 40 : 60);
  c.id = previo ? previo.id : limpio(b.id, 40).toLowerCase();
  c.telefono = tel10(b.telefono ?? c.telefono);
  delete c.telefonoFormateado;
  if (!PLANES.includes(c.plan || "")) throw new Err("Plan no válido.");
  if (!PAGOS.includes(c.pago || "")) throw new Err("Forma de pago no válida.");
  if (c.fechaAlta && !/^\d{4}-\d{2}-\d{2}$/.test(c.fechaAlta)) throw new Err("La fecha de alta debe ser AAAA-MM-DD.");
  if (!c.pago) delete c.pago;
  const sv = limpiarServicios(b.servicios);
  if (sv) c.servicios = sv;
  const cob = limpiarCobertura(b.cobertura);
  if (cob) c.cobertura = cob;
  if (!c.ciudad) delete c.ciudad;
  if (!c.servicios) c.servicios = [];
  return c;
}

async function generarPin(env, id) {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  const pin = String(n).padStart(6, "0");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${id}:${pin}`));
  await env.PINS.put(`pin:${id}`, [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join(""));
  return pin;
}

// ---- Paquetes de venta (src/data/planes.json, publico: los precios ya estan en el sitio).
function validarPaquete(p, donde) {
  if (!p || typeof p !== "object") throw new Err(`Falta el paquete ${donde}.`);
  if (!ID_RE.test(p.id || "")) throw new Err(`Paquete ${donde}: id invalido.`);
  for (const k of ["nombre", "resumen", "etiqueta"]) if (typeof p[k] !== "string") throw new Err(`Paquete ${p.id}: ${k} debe ser texto.`);
  for (const k of ["destacado", "porChofer"]) if (typeof p[k] !== "boolean") throw new Err(`Paquete ${p.id}: ${k} debe ser true/false.`);
  for (const k of Object.keys(LIM)) if (!NUM(p[k]) || p[k] < 0 || p[k] > LIM[k]) throw new Err(`Paquete ${p.id}: ${k} invalido.`);
  if (p.anualPct != null && (!NUM(p.anualPct) || p.anualPct < 0 || p.anualPct > 100)) throw new Err(`Paquete ${p.id}: anualPct invalido.`);
  if (!Array.isArray(p.caracteristicas) || p.caracteristicas.length === 0 || p.caracteristicas.length > 12)
    throw new Err(`Paquete ${p.id}: entre 1 y 12 caracteristicas.`);
  if (!p.caracteristicas.every((x) => typeof x === "string" && x.trim() && x.length <= 120))
    throw new Err(`Paquete ${p.id}: cada caracteristica debe ser texto corto.`);
}

function validarPlanes(nuevo) {
  const o = nuevo.oferta;
  if (!o || typeof o !== "object") throw new Err("Falta la oferta.");
  if (typeof o.titulo !== "string" || !o.titulo.trim() || o.titulo.length > 60) throw new Err("Oferta: titulo invalido.");
  if (typeof o.activa !== "boolean") throw new Err("Oferta: activa debe ser true/false.");
  if (!NUM(o.cupo) || o.cupo < 0 || o.cupo > 999) throw new Err("Oferta: cupo invalido.");
  if (o.hasta && !/^\d{4}-\d{2}-\d{2}$/.test(o.hasta)) throw new Err("Oferta: hasta debe ser AAAA-MM-DD.");
  if (typeof o.nota !== "string" || o.nota.length > 240) throw new Err("Oferta: nota invalida.");
  if (!Array.isArray(nuevo.paquetes) || nuevo.paquetes.length !== 3) throw new Err("Debe haber exactamente 3 paquetes.");
  const ids = new Set();
  nuevo.paquetes.forEach((p, i) => {
    validarPaquete(p, i + 1);
    if (ids.has(p.id)) throw new Err(`Paquete repetido: ${p.id}.`);
    ids.add(p.id);
  });
}

// ---- Registro por vinculo de un solo uso.
// La invitacion vive en KV: inv:<token> = { telefono, creado, expira }.
// Al guardar el chofer se borra la llave: el vinculo ya no sirve.
const slug = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

async function leerInvitacion(env, t) {
  if (!/^[a-f0-9]{32}$/.test(String(t || ""))) throw new Err("Vinculo invalido.", 404);
  const raw = await env.PINS.get(`inv:${t}`);
  if (!raw) throw new Err("Este vinculo ya se uso o no existe.", 404);
  let inv = null;
  try { inv = JSON.parse(raw); } catch {}
  if (!inv || !inv.telefono) throw new Err("Vinculo invalido.", 404);
  if (inv.expira && Date.parse(inv.expira) < Date.now()) {
    await env.PINS.delete(`inv:${t}`);
    throw new Err("Este vinculo expiro. Pide uno nuevo.", 410);
  }
  return inv;
}

export async function registro(req, env, { json }) {
  const url = new URL(req.url);
  const t = url.searchParams.get("t") || "";
  try {
    const inv = await leerInvitacion(env, t);
    if (req.method === "GET") return json({ ok: true, telefono: inv.telefono, plan: inv.plan || "" });
    if (req.method !== "POST") throw new Err("Metodo no permitido.", 405);
    const raw = await req.text();
    if (raw.length > 12000) throw new Err("Datos demasiado grandes.", 413);
    let b = {};
    try { b = JSON.parse(raw || "{}"); } catch {}
    const tel = tel10(b.telefono);
    if (tel !== tel10(inv.telefono)) throw new Err("El telefono no coincide con la invitacion.", 400);
    const nombre = limpio(b.nombre, 60);
    if (!nombre) throw new Err("Falta el nombre.", 400);
    const id = slug(b.id || nombre);
    if (!ID_RE.test(id)) throw new Err("Escribe tu nombre y apellido.", 400);
    const c = normalizarChofer({
      nombre,
      telefono: tel,
      titulo: limpio(b.titulo, 60) || "Movilidad Ejecutiva",
      zona: limpio(b.zona, 60),
      placa: limpio(b.placa, 20),
      unidad: limpio(b.unidad, 40),
      plan: inv.plan || (["tarjeta", "pro", "flota"].includes(b.plan) ? b.plan : "pro"),
      pago: b.pago === "anual" ? "anual" : "mensual",
      servicios: Array.isArray(b.servicios) ? b.servicios : [],
      id,
    }, null);
    c.fechaAlta = new Date().toISOString().slice(0, 10);
    const flotas = (await gh(env).leer("src/data/flotas.json")).datos;
    const tope = maxChoferes(env);
    await modificar(env, "src/data/choferes.json", `Registro: alta de ${id}`, (l) => {
      if (tope && l.length >= tope) throw new Err(`Estamos en etapa de pruebas: el registro esta limitado a ${tope} choferes. Escribe al administrador para ampliar el cupo.`, 403);
      if (l.some((x) => x.id === id)) throw new Err("Ya existe un chofer con ese nombre. Escribe tu nombre completo.", 409);
      if (l.some((x) => tel10(x.telefono) === tel)) throw new Err("Ese telefono ya esta registrado.", 409);
      l.push(c);
      return l;
    }, (l) => validarChoferes(l, flotas));
    await env.PINS.delete(`inv:${t}`);
    const pin = await generarPin(env, id);
    // Aviso al administrador: si el correo falla, el alta ya quedo hecha.
    if (env.RESEND_API_KEY) {
      try {
        await enviarCorreo(env, {
          asunto: `Nuevo chofer en REXI: ${nombre}`,
          texto: `${nombre} se registro con el telefono ${tel} (plan ${c.plan || "pro"}). Panel: https://rexi-movility.pages.dev/chofer/${id}/`,
          html: paginaCorreo(env, "Nuevo chofer registrado", [
            `<b>${nombre}</b> acaba de registrarse en REXI con el telefono <b>${tel}</b>.`,
            `Plan: <b>${c.plan || "pro"}</b>. Ya tiene su PIN y su tarjeta digital.`,
          ], { url: `https://rexi-movility.pages.dev/chofer/${id}/`, texto: "Ver su panel" }),
        });
      } catch {}
    }
    return json({ ok: true, id, pin, panel: `/chofer/${id}/`, tarjeta: `/t/${id}/` });
  } catch (e) {
    if (e instanceof Err) return json({ error: e.message }, e.status);
    return json({ error: "Error inesperado: " + (e.message || e) }, 500);
  }
}

// ---- Invitaciones de un solo uso (las crea el administrador desde /admin/).
// Cada enlace vive en KV como inv:<token> con el teléfono y una caducidad.
const TEL_RE = /^\d{10}$/;
const token32 = () => {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
};

function telefonosDe(v) {
  const arr = Array.isArray(v) ? v : String(v ?? "").split(/[\n,;]+/);
  const out = [];
  for (const x of arr) {
    const t = String(x ?? "").replace(/\D/g, "").slice(-10);
    if (TEL_RE.test(t) && !out.includes(t)) out.push(t);
    if (out.length >= 20) break;
  }
  return out;
}

async function listarInvitaciones(env) {
  const { keys } = await env.PINS.list({ prefix: "inv:", limit: 100 });
  const out = keys.map((k) => {
    const m = k.metadata || {};
    return { token: k.name.slice(4), telefono: m.telefono || "", creado: m.creado || "", expira: m.expira || "", plan: m.plan || "" };
  });
  // Enlaces creados sin metadatos (versiones anteriores): se leen para mostrar el teléfono.
  const faltan = out.filter((x) => !x.telefono).slice(0, 10);
  await Promise.all(faltan.map(async (x) => {
    try {
      const raw = await env.PINS.get(`inv:${x.token}`);
      const i = raw ? JSON.parse(raw) : null;
      if (i) { x.telefono = i.telefono || ""; x.creado = i.creado || ""; x.expira = i.expira || ""; x.plan = i.plan || ""; }
    } catch {}
  }));
  return out.filter((x) => x.telefono).sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
}

// ---- Correo, contraseña del administrador y mensajes a los choferes.
const correoAdmin = (env) => String(env.ADMIN_EMAIL || "1booksexpert@gmail.com").trim().toLowerCase();
const MAX_MENSAJES = 100;
// Tope de choferes para la etapa de pruebas (MAX_CHOFERES en wrangler.toml). 0 = sin limite.
const maxChoferes = (env) => {
  const n = Math.floor(Number(env.MAX_CHOFERES));
  return n > 0 ? n : 0;
};

function paginaCorreo(env, titulo, parrafos, boton) {
  const p = parrafos.map((t) => `<p style="margin:0 0 14px;line-height:1.5">${t}</p>`).join("");
  const b = boton
    ? `<p style="margin:22px 0"><a href="${boton.url}" style="background:#ffc72c;color:#14213d;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px;display:inline-block">${boton.texto}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f3f5f8;padding:24px;font-family:'Segoe UI',system-ui,sans-serif;color:#14213d">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;padding:26px">
<p style="margin:0 0 18px;font-weight:800;font-size:20px">🚕 REXI Movilidad</p>
<h1 style="margin:0 0 16px;font-size:19px">${titulo}</h1>${p}${b}
<p style="margin:24px 0 0;color:#5b6577;font-size:12px">Este aviso se envió a ${correoAdmin(env)}</p>
</div></body></html>`;
}

async function enviarCorreo(env, { asunto, texto, html }) {
  if (!env.RESEND_API_KEY) throw new Err("Falta el secreto RESEND_API_KEY en el Worker para enviar correos.", 503);
  if (String(env.RESEND_API_KEY).trim().length < 10) {
    throw new Err("La llave RESEND_API_KEY se guardó incompleta. Vuelve a cargarla y pega el valor con clic derecho (no con Ctrl+V).", 503);
  }
  const remitente = String(env.ADMIN_FROM || "REXI Movilidad <onboarding@resend.dev>").trim();
  // Algunos proveedores rechazan el formato "Nombre <correo>": reintentamos con el correo solo.
  const soloCorreo = (remitente.match(/<([^>]+)>/)?.[1] || remitente).trim();
  const intento = async (from) => {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${String(env.RESEND_API_KEY).trim()}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to: [correoAdmin(env)], subject: asunto, text: texto, html }),
    });
    const cuerpo = await r.text().catch(() => "");
    return { ok: r.ok, status: r.status, cuerpo: (cuerpo || "respuesta vacía").slice(0, 400) };
  };
  let r = await intento(remitente);
  if (!r.ok && r.status >= 400 && r.status < 500 && soloCorreo !== remitente) {
    const r2 = await intento(soloCorreo);
    if (r2.ok) r = r2;
    else r = { ...r2, cuerpo: r.cuerpo + " | " + r2.cuerpo };
  }
  if (!r.ok) throw new Err("No pude enviar el correo (" + r.status + "): " + (r.cuerpo || "respuesta vacía de Resend"), 502);}

// Cloudflare Workers topa PBKDF2 en 100,000 iteraciones (mas da error).
const ITER_CLAVE = 100000;
const hashClave = async (clave, salt, iter = ITER_CLAVE) => {
  const e = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", e.encode(clave), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: e.encode(salt), iterations: Math.min(iter, 100000), hash: "SHA-256" }, k, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
};
async function claveGuardada(env) {
  try { const g = JSON.parse((await env.PINS.get("admin:clave")) || "null"); return g && g.hash && g.salt ? g : null; } catch { return null; }
}
async function claveValida(env, intento, igual) {
  if (!intento) return false;
  if (env.ADMIN_PASSWORD && igual(intento, env.ADMIN_PASSWORD)) return true;
  const g = await claveGuardada(env);
  return !!(g && igual(await hashClave(intento, g.salt, g.iter || ITER_CLAVE), g.hash));
}
async function guardarClave(env, nueva) {
  const salt = token32();
  await env.PINS.put("admin:clave", JSON.stringify({ salt, hash: await hashClave(nueva, salt), iter: ITER_CLAVE, actualizado: new Date().toISOString() }));
}

async function leerMensajes(env) {
  try { const l = JSON.parse((await env.PINS.get("admin:mensajes")) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}

async function leerHistorial(env, id) {
  try { const l = JSON.parse((await env.PINS.get(`hist:${id}`)) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}

async function leerCuerpo(req, max = 12000) {
  const raw = await req.text();
  if (raw.length > max) throw new Err("Datos demasiado grandes.", 413);
  try { return JSON.parse(raw || "{}"); } catch { return {}; }
}

async function recuperar(env, req, json) {
  const b = await leerCuerpo(req, 2000);
  const email = String(b.email || "").trim().toLowerCase();
  if (email !== correoAdmin(env)) return json({ ok: true }); // no revela si el correo coincide
  const ip = String(req.headers.get("cf-connecting-ip") || "0");
  const k = `reset:ip:${ip}`;
  if (await env.PINS.get(k)) throw new Err("Ya pediste un enlace hace un momento. Espera unos minutos.", 429);
  if (!env.RESEND_API_KEY) throw new Err("El correo todavía no está configurado (falta el secreto RESEND_API_KEY).", 503);
  const token = token32();
  await env.PINS.put(`reset:${token}`, JSON.stringify({ creado: new Date().toISOString() }), { expirationTtl: 1800 });
  const url = `https://rexi-movility.pages.dev/admin/?reset=${token}`;
  await enviarCorreo(env, {
    asunto: "REXI: restablece tu contraseña de administrador",
    texto: `Elige tu nueva contraseña aquí (vale 30 minutos y una sola vez): ${url}`,
    html: paginaCorreo(env, "Restablecer contraseña", [
      "Recibimos una solicitud para cambiar la contraseña del panel de administración de REXI.",
      "El enlace vale <b>30 minutos</b> y solo se puede usar <b>una vez</b>. Si no fuiste tú, ignora este correo: tu contraseña actual sigue funcionando.",
    ], { url, texto: "Elegir nueva contraseña" }),
  });
  await env.PINS.put(k, "1", { expirationTtl: 300 });
  return json({ ok: true });
}

async function recuperarCanjear(env, req, json) {
  const b = await leerCuerpo(req, 2000);
  const token = String(b.token || ""), nueva = String(b.nueva || "");
  if (!/^[a-f0-9]{32}$/.test(token)) throw new Err("Enlace inválido o vencido. Pide uno nuevo.", 400);
  if (!(await env.PINS.get(`reset:${token}`))) throw new Err("Enlace inválido o vencido. Pide uno nuevo.", 410);
  if (nueva.length < 10) throw new Err("La contraseña debe tener al menos 10 caracteres.", 400);
  if (nueva.length > 200) throw new Err("Contraseña demasiado larga.", 400);
  await guardarClave(env, nueva);
  await env.PINS.delete(`reset:${token}`);
  return json({ ok: true });
}

export async function admin(req, env, { json, igual }) {

  const url = new URL(req.url);
  const ruta = url.pathname.replace(/^\/api\/admin\/?/, "");
  try {
    // Públicas: recuperar la contraseña por correo (con límite por IP).
    if (ruta === "recuperar" && req.method === "POST") return await recuperar(env, req, json);
    if (ruta === "recuperar/canjear" && req.method === "POST") return await recuperarCanjear(env, req, json);

    const guardada = await claveGuardada(env);
    if (!env.ADMIN_PASSWORD && !guardada) throw new Err("Falta configurar la contraseña del administrador.", 503);
    const guard = env.GUARD.get(env.GUARD.idFromName("__admin"));
    const estado = await (await guard.fetch("https://do/check")).json();
    if (estado.bloqueado) return json({ error: `Demasiados intentos. Espera ${Math.ceil(estado.segundos / 60)} min.` }, 429);
    if (!(await claveValida(env, req.headers.get("x-admin") || "", igual))) {
      await guard.fetch("https://do/fail", { method: "POST" });
      return json({ error: "Contraseña incorrecta." }, 401);
    }
    await guard.fetch("https://do/ok", { method: "POST" });

    if (ruta === "historial" && req.method === "GET") {
      const id = String(url.searchParams.get("id") || "").trim().toLowerCase();
      if (!ID_RE.test(id)) throw new Err("Ese chofer no existe.", 404);
      return json({ viajes: await leerHistorial(env, id) });
    }
    if (ruta === "datos" && req.method === "GET") {
      const g = gh(env);
      const [c, f, p, k, inv, msg] = await Promise.all([g.leer("src/data/choferes.json"), g.leer("src/data/flotas.json"), g.leer(PL_JSON), env.PINS.list({ prefix: "pin:" }), listarInvitaciones(env), leerMensajes(env)]);
      return json({ choferes: c.datos, flotas: f.datos, planes: p.datos, conPin: k.keys.map((x) => x.name.slice(4)), invitaciones: inv, mensajes: msg });
    }
    if (req.method !== "POST") throw new Err("Método no permitido.", 405);
    const raw = await req.text();
    if (raw.length > 20000) throw new Err("Datos demasiado grandes.", 413);
    const b = JSON.parse(raw || "{}");

    if (ruta === "clave") {
      const actual = String(b.actual || ""), nueva = String(b.nueva || "");
      if (!(await claveValida(env, actual, igual))) throw new Err("La contraseña actual no es correcta.", 401);
      if (nueva.length < 10) throw new Err("La nueva contraseña debe tener al menos 10 caracteres.", 400);
      if (nueva.length > 200) throw new Err("Contraseña demasiado larga.", 400);
      await guardarClave(env, nueva);
      return json({ ok: true });
    }

    if (ruta === "mensaje") {
      const texto = limpio(b.texto, 600);
      if (!texto) throw new Err("Escribe el mensaje.", 400);
      const ids = b.ids === "todos" ? null : (Array.isArray(b.ids) ? b.ids : []).map((x) => limpio(x, 40).toLowerCase()).filter(Boolean);
      if (ids && !ids.length) throw new Err("Elige al menos un chofer.", 400);
      const choferes = (await gh(env).leer("src/data/choferes.json")).datos;
      const destinos = (ids ? choferes.filter((c) => ids.includes(c.id)) : choferes.filter((c) => c.activo !== false)).map((c) => c.id);
      if (!destinos.length) throw new Err("No hay destinatarios.", 400);
      const lista = await leerMensajes(env);
      const m = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        texto, plantilla: limpio(b.plantilla, 20), destinatarios: destinos,
        creado: new Date().toISOString(), por: "admin",
      };
      lista.unshift(m);
      await env.PINS.put("admin:mensajes", JSON.stringify(lista.slice(0, MAX_MENSAJES)));
      return json({ ok: true, mensaje: m });
    }
    if (ruta === "mensaje/borrar") {
      const id = limpio(b.id, 40);
      if (!id) throw new Err("Falta el mensaje.", 400);
      const lista = (await leerMensajes(env)).filter((m) => m.id !== id);
      await env.PINS.put("admin:mensajes", JSON.stringify(lista));
      return json({ ok: true });
    }

    if (ruta === "invitar") {
      const tels = telefonosDe(b.telefonos ?? b.telefono);
      if (!tels.length) throw new Err("Escribe al menos un celular de 10 dígitos.", 400);
      const dias = Math.max(1, Math.min(30, Math.floor(Number(b.dias)) || 7));
      const plan = ["tarjeta", "pro", "flota"].includes(b.plan) ? b.plan : "pro";
      const actuales = (await gh(env).leer("src/data/choferes.json")).datos;
      const ya = new Set(actuales.map((c) => tel10(c.telefono)));
      const creado = new Date().toISOString();
      const expira = new Date(Date.now() + dias * 86400000).toISOString();
      const creadas = [], errores = [];
      for (const t of tels) {
        if (ya.has(t)) { errores.push({ telefono: t, error: "Ya está registrado como chofer." }); continue; }
        const token = token32();
        await env.PINS.put(`inv:${token}`, JSON.stringify({ telefono: t, creado, expira, plan }), {
          expirationTtl: dias * 86400,
          metadata: { telefono: t, creado, expira, plan },
        });
        creadas.push({ token, telefono: t, creado, expira, plan });
      }
      return json({ creadas, errores });
    }
    if (ruta === "invitar/borrar") {
      const token = String(b.token || "");
      if (!/^[a-f0-9]{32}$/.test(token)) throw new Err("Enlace inválido.", 400);
      await env.PINS.delete(`inv:${token}`);
      return json({ ok: true });
    }

    const id = limpio(b.id ?? b.chofer?.id, 40).toLowerCase();
    const F = "src/data/flotas.json", C = "src/data/choferes.json";
    const flotasActuales = async () => (await gh(env).leer(F)).datos;

    if (ruta === "chofer") {
      const flotas = await flotasActuales();
      const nuevo = !!b.nuevo;
      const out = await modificar(env, C, `Editor: ${nuevo ? "alta" : "cambios"} de ${id}`, (lista) => {
        const i = lista.findIndex((x) => x.id === id);
        if (nuevo && i >= 0) throw new Err("Ya existe un chofer con ese id.");
        if (!nuevo && i < 0) throw new Err("Ese chofer ya no existe.");
        const c = normalizarChofer(b.chofer || {}, nuevo ? null : lista[i]);
        if (nuevo) {
          const tope = maxChoferes(env);
          if (tope && lista.length >= tope) throw new Err(`Estamos en etapa de pruebas: el alta esta limitada a ${tope} choferes.`, 403);
          c.fechaAlta = c.fechaAlta || new Date().toISOString().slice(0, 10);
          lista.push(c);
        } else lista[i] = c;
        return lista;
      }, (l) => validarChoferes(l, flotas));
      const resp = { ok: true, choferes: out };
      if (nuevo) resp.pin = await generarPin(env, id);
      return json(resp);
    }
    if (ruta === "chofer/estado") {
      const flotas = await flotasActuales();
      const activo = !!b.activo;
      const out = await modificar(env, C, `Editor: ${activo ? "activar" : "desactivar"} ${id}`, (lista) => {
        const c = lista.find((x) => x.id === id);
        if (!c) throw new Err("Ese chofer ya no existe.");
        if (activo) delete c.activo; else c.activo = false;
        return lista;
      }, (l) => validarChoferes(l, flotas));
      if (!activo) await env.PINS.delete(`pin:${id}`); // desactivado = ya no puede iniciar viajes
      return json({ ok: true, choferes: out });
    }
    if (ruta === "chofer/borrar") {
      const flotas = await flotasActuales();
      const out = await modificar(env, C, `Editor: borrar ${id}`, (lista) => {
        if (!lista.some((x) => x.id === id)) throw new Err("Ese chofer ya no existe.");
        return lista.filter((x) => x.id !== id);
      }, (l) => validarChoferes(l, flotas));
      await env.PINS.delete(`pin:${id}`);
      await env.PINS.delete(`hist:${id}`);
      return json({ ok: true, choferes: out });
    }
    if (ruta === "pin") {
      const { datos } = await gh(env).leer(C);
      if (!datos.some((x) => x.id === id)) throw new Err("Ese chofer no existe.");
      return json({ ok: true, pin: await generarPin(env, id) });
    }
    if (ruta === "flota") {
      const f = b.flota || {};
      const fid = limpio(f.id, 40).toLowerCase();
      const out = await modificar(env, F, `Editor: flota ${fid}`, (lista) => {
        if (!ID_RE.test(fid)) throw new Err("El id de la flota debe ir en minúsculas, sin acentos ni espacios.");
        const nombre = limpio(f.nombre, 60);
        if (!nombre) throw new Err("Falta el nombre de la flota.");
        const wa = String(f.whatsappDueno || "").replace(/\D/g, "");
        if (wa && (wa.length < 10 || wa.length > 13)) throw new Err("El WhatsApp del dueño debe llevar lada (10 a 13 dígitos).");
        const o = { id: fid, nombre, whatsappDueno: wa };
        const i = lista.findIndex((x) => x.id === fid);
        if (i >= 0) lista[i] = { ...lista[i], ...o }; else lista.push(o);
        return lista;
      }, () => {});
      return json({ ok: true, flotas: out });
    }
    if (ruta === "flota/borrar") {
      const { datos } = await gh(env).leer(C);
      const usan = datos.filter((x) => x.flota === id).map((x) => x.nombre);
      if (usan.length) throw new Err(`No se puede borrar: la usan ${usan.join(", ")}. Cámbialos de flota primero.`);
      const out = await modificar(env, F, `Editor: borrar flota ${id}`, (l) => l.filter((x) => x.id !== id), () => {});
      return json({ ok: true, flotas: out });
    }
    if (ruta === "planes") {
      if (!b || typeof b !== "object" || Array.isArray(b)) throw new Err("Paquetes no validos.");
      validarPlanes(b);
      const out = await modificar(env, PL_JSON, "Editor: actualizar paquetes de venta", () => b, validarPlanes);
      return json({ ok: true, planes: out });
    }
    throw new Err("Ruta no encontrada.", 404);
  } catch (e) {
    if (e instanceof Err) return json({ error: e.message }, e.status);
    return json({ error: "Error inesperado: " + (e.message || e) }, 500);
  }
}
