/* Ribert Studio móvil — sus canciones con letra, acordes y karaoke, sin internet.
   Las canciones llegan en paquetes .ribert creados en el computador. Más adelante, la misma
   interfaz podrá recibirlas desde un servidor en la nube (ver «origen» más abajo). */
import { PitchShifter } from "./vendor/soundtouch.js";

const VERSION = "1.0.0";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mmss = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const pref = (k, d) => { try { return localStorage.getItem("ribert." + k) ?? d; } catch (_) { return d; } };
const fijar = (k, v) => { try { localStorage.setItem("ribert." + k, v); } catch (_) { /* nada */ } };
const S = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  mas: S('<path d="M12 5v14M5 12h14"/>'), atras: S('<path d="M19 12H5M11 18l-6-6 6-6"/>'), ajustes: S('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  pausa: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  nota: S('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'), menu: S('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>'),
  mic: S('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4"/>'), pantalla: S('<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>'),
  lapiz: S('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'), papelera: S('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'), compartir: S('<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>'),
  metro: S('<path d="M7 21 10 3h4l3 18zM12 14l6-8"/>'), cerrar: S('<path d="M6 6l12 12M18 6 6 18"/>'), flecha: S('<path d="m9 6 6 6-6 6"/>'),
};
function aviso(txt, tipo = "") { const t = document.createElement("div"); t.className = `toast ${tipo}`; t.textContent = txt; $("#avisos").append(t); setTimeout(() => t.remove(), tipo ? 7000 : 3500); }

/* ------------------------------------------------------------ almacén en el teléfono */
let _db;
function db() {
  return _db || (_db = new Promise((ok, mal) => {
    const r = indexedDB.open("ribert", 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("canciones", { keyPath: "id" }); d.createObjectStore("blobs"); d.createObjectStore("tomas", { keyPath: "n", autoIncrement: true }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  }));
}
async function tx(almacen, modo, f) {
  const d = await db();
  return new Promise((ok, mal) => { const t = d.transaction(almacen, modo); const r = f(t.objectStore(almacen)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => mal(t.error); });
}
/* «origen»: de dónde salen las canciones. Hoy, del almacén del teléfono; después podrá ser la nube. */
const origen = {
  lista: () => tx("canciones", "readonly", (s) => s.getAll()),
  cancion: (id) => tx("canciones", "readonly", (s) => s.get(id)),
  guardar: (c) => tx("canciones", "readwrite", (s) => s.put(c)),
  blob: (clave) => tx("blobs", "readonly", (s) => s.get(clave)),
  ponerBlob: (clave, b) => tx("blobs", "readwrite", (s) => s.put(b, clave)),
  async borrar(c) { await tx("canciones", "readwrite", (s) => s.delete(c.id)); for (const p of c.pistas) await tx("blobs", "readwrite", (s) => s.delete(`${c.id}/${p.clave}`)); await tx("blobs", "readwrite", (s) => s.delete(`${c.id}/portada`)); },
  tomas: () => tx("tomas", "readonly", (s) => s.getAll()),
  ponerToma: (t) => tx("tomas", "readwrite", (s) => s.add(t)),
  borrarToma: (n) => tx("tomas", "readwrite", (s) => s.delete(n)),
};

async function importar(archivo, alAvanzar) {
  let zip;
  try { zip = await JSZip.loadAsync(archivo); } catch (_) { throw new Error("Ese archivo no es un paquete de Ribert Studio."); }
  const man = zip.file("ribert.json");
  if (!man) throw new Error("Ese archivo no es un paquete de Ribert Studio.");
  const datos = JSON.parse(await man.async("string"));
  let i = 0;
  for (const c of datos.canciones) {
    alAvanzar && alAvanzar(i++ / datos.canciones.length, c.titulo);
    for (const p of c.pistas) { await origen.ponerBlob(`${c.id}/${p.clave}`, new Blob([await zip.file(p.archivo).async("arraybuffer")], { type: "audio/mpeg" })); }
    if (c.portada && zip.file(c.portada)) await origen.ponerBlob(`${c.id}/portada`, new Blob([await zip.file(c.portada).async("arraybuffer")], { type: "image/jpeg" }));
    const previa = await origen.cancion(c.id);
    await origen.guardar({ ...c, tienePortada: !!c.portada, letra: previa?.letraEditada ? previa.letra : c.letra, letraEditada: previa?.letraEditada || false, agregado: Date.now() });
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  return datos.canciones.length;
}

/* ------------------------------------------------------------ acordes */
const T = { es: [["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"], ["Do", "Reb", "Re", "Mib", "Mi", "Fa", "Solb", "Sol", "Lab", "La", "Sib", "Si"]],
  en: [["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]] };
function bemoles(tono, tr) { if (!tono) return true; const r = (tono.raiz + tr + 120) % 12; return [5, 10, 3, 8, 1, 6].includes(tono.cal === "maj" ? r : (r + 3) % 12); }
function acorde(s, tono, tr) { if (!s || s.raiz == null) return "—"; return T[pref("notacion", "es")][bemoles(tono, tr) ? 1 : 0][(s.raiz + tr + 120) % 12] + (s.cal === "min" ? "m" : ""); }

/* ------------------------------------------------------------ motor de audio: normal, o con cambio de tono */
class Motor {
  constructor() { this.a = new Audio(); this.a.preservesPitch = true; this.tr = 0; this.vel = 1; this.sh = null; this.ctx = null; this.sonando = false; this.tSh = 0; this.buf = null; this.url = ""; this.alTerminar = null; this.a.onended = () => { this.sonando = false; this.alTerminar && this.alTerminar(); }; }
  contexto() { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === "suspended") this.ctx.resume(); return this.ctx; }
  async cargar(blob, mantener) {
    const t = mantener ? this.t : 0, son = mantener && this.sonando;
    this.pausa(); this._soltar(); this.blob = blob; this.buf = null;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(blob); this.a.src = this.url;
    await new Promise((ok) => { this.a.onloadedmetadata = ok; this.a.onerror = ok; });
    this.a.playbackRate = this.vel;
    if (this.tr !== 0) await this._armar();
    this.ir(t); if (son) this.play();
  }
  get dur() { return this.buf ? this.buf.duration : (this.a.duration || 0); }
  get t() { return this.sh ? this.tSh : this.a.currentTime; }
  ir(t) { t = Math.max(0, Math.min(t, this.dur || t)); if (this.sh) { this.sh.percentagePlayed = this.dur ? t / this.dur : 0; this.tSh = t; } else this.a.currentTime = t; }
  play() { this.sonando = true; if (this.sh) { this.contexto(); this.sh.connect(this.ctx.destination); } else this.a.play().catch(() => { this.sonando = false; }); }
  pausa() { this.sonando = false; if (this.sh) { try { this.sh.disconnect(); } catch (_) { /* nada */ } } else this.a.pause(); }
  velocidad(v) { this.vel = v; this.a.playbackRate = v; if (this.sh) this.sh.tempo = v; }
  _soltar() { if (this.sh) { try { this.sh.disconnect(); } catch (_) { /* nada */ } this.sh = null; } }
  async _armar() {
    const ctx = this.contexto();
    if (!this.buf) this.buf = await ctx.decodeAudioData(await this.blob.arrayBuffer());
    this.sh = new PitchShifter(ctx, this.buf, 4096);
    this.sh.pitchSemitones = this.tr; this.sh.tempo = this.vel;
    this.sh.on("play", (d) => { this.tSh = d.timePlayed; if (d.percentagePlayed >= 99.9 && this.sonando) { this.pausa(); this.alTerminar && this.alTerminar(); } });
  }
  async tono(n) {
    if (n === this.tr) return;
    const t = this.t, son = this.sonando;
    this.pausa(); this._soltar(); this.tr = n;
    if (n !== 0) await this._armar();
    this.ir(t); if (son) this.play();
  }
  cerrar() { this.pausa(); this._soltar(); if (this.url) URL.revokeObjectURL(this.url); if (this.ctx) this.ctx.close().catch(() => {}); }
}

/* ------------------------------------------------------------ vistas */
const app = $("#app");
let limpiar = null;
function hoja(html, alAbrir) {
  const h = document.createElement("div"); h.className = "hoja"; h.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`;
  document.body.append(h); const cerrar = () => h.remove();
  h.onclick = (e) => { if (e.target === h) cerrar(); }; alAbrir && alAbrir(h, cerrar); return cerrar;
}
async function tapa(c) { const b = c.tienePortada ? await origen.blob(`${c.id}/portada`) : null; return b ? `<img src="${URL.createObjectURL(b)}" alt="">` : esc((c.titulo || "?").trim().slice(0, 1).toUpperCase()); }

async function vistaBiblioteca() {
  const lista = (await origen.lista()).sort((a, b) => a.titulo.localeCompare(b.titulo, "es"));
  app.innerHTML = `<header class="barra"><img src="iconos/icono-192.png" alt=""><h1>Ribert Studio<small>Sus canciones</small></h1>
      <button class="ib" id="aj" aria-label="Ajustes">${I.ajustes}</button><button class="ib" id="imp" aria-label="Agregar canciones">${I.mas}</button></header>
    <div class="contenido"><input type="file" id="arch" hidden>
    ${lista.length ? `${lista.length > 6 ? `<input class="buscar" type="search" placeholder="Buscar una canción" aria-label="Buscar">` : ""}<div class="lista" id="lista"></div>` : `<div class="vacio">${I.nota}<h2>Todavía no hay canciones</h2>
      <p>Las canciones se preparan en el computador y se traen aquí en un paquete.</p>
      <ol><li>En el computador, abra Ribert Studio → Mis canciones → <b>Paquete para el teléfono</b>.</li><li>Envíe ese archivo al teléfono (WhatsApp, correo, Drive o cable).</li><li>Toque el botón de abajo y elija el archivo.</li></ol>
      <button class="boton prin" id="imp2">${I.mas} Agregar canciones</button></div>`}</div>`;
  const pintar = async (q = "") => {
    const cont = $("#lista"); if (!cont) return;
    const f = lista.filter((c) => (c.titulo + " " + (c.album || "")).toLowerCase().includes(q.toLowerCase()));
    cont.innerHTML = (await Promise.all(f.map(async (c) => `<button class="item" data-id="${esc(c.id)}"><div class="tapa">${await tapa(c)}</div><div><b>${esc(c.titulo)}</b><small>${esc([c.artista, c.album].filter(Boolean).join(" · "))}</small></div>${I.flecha}</button>`))).join("") || '<p class="nota">No encontré canciones con ese nombre.</p>';
    $$(".item", cont).forEach((b) => (b.onclick = () => (location.hash = "#c/" + encodeURIComponent(b.dataset.id))));
  };
  await pintar();
  const bq = $(".buscar"); if (bq) bq.oninput = (e) => pintar(e.target.value);
  const elegir = () => $("#arch").click();
  $("#imp").onclick = elegir; if ($("#imp2")) $("#imp2").onclick = elegir;
  $("#aj").onclick = () => (location.hash = "#ajustes");
  $("#arch").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const cerrar = hoja(`<h2>Agregando canciones…</h2><p id="iq" class="nota">Leyendo el paquete</p><div class="progreso"><i></i></div>`);
    try { const n = await importar(f, (p, t) => { $("#iq").textContent = t; $(".progreso i").style.width = `${p * 100}%`; }); cerrar(); aviso(`${n} ${n === 1 ? "canción agregada" : "canciones agregadas"}.`); vistaBiblioteca(); }
    catch (er) { cerrar(); aviso(er.message, "error"); }
  };
}

async function vistaCancion(id) {
  const c = await origen.cancion(id);
  if (!c) { location.hash = ""; return; }
  const m = new Motor();
  const conVoz = c.pistas.find((p) => p.clave === "voz") || c.pistas[0], sinVoz = c.pistas.find((p) => p.clave === "sinvoz");
  let pista = conVoz, tr = 0, ult = -2, ultAc = -2, sig = 0, tPrev = 0, vivo = true, rec = null;
  app.innerHTML = `<div class="rep ${pref("veracordes", "1") === "1" ? "" : "sin-acordes"}">
    <header class="barra"><button class="ib" id="volver" aria-label="Volver">${I.atras}</button><h1>${esc(c.titulo)}<small>${esc([c.artista, c.album].filter(Boolean).join(" · "))}</small></h1><button class="ib" id="menu" aria-label="Más opciones">${I.menu}</button></header>
    <div class="acordes"><div class="ac-ahora" id="ac">—</div><div class="ac-sig" id="acs"></div></div>
    <div class="letra" id="letra"></div>
    <div class="panel"><div class="estado" id="est"></div>
      <div class="transporte"><button class="play" id="pp" aria-label="Reproducir">${I.play}</button><div><input type="range" id="pos" min="0" max="1000" value="0" aria-label="Posición"><div class="tiempos"><span id="ta">0:00</span><span id="tt">0:00</span></div></div></div>
      <div class="controles">
        ${sinVoz ? `<button class="chip on" id="voz" aria-pressed="true">Voz</button>` : ""}
        <button class="chip ${pref("veracordes", "1") === "1" ? "on" : ""}" id="vac">Acordes</button>
        <div class="chip tono"><button id="tm" aria-label="Bajar medio tono">−</button><b id="tv">Tono</b><button id="tp" aria-label="Subir medio tono">+</button></div>
        <label class="chip">Velocidad <select id="vel" aria-label="Velocidad">${[0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => `<option value="${v}" ${v === 1 ? "selected" : ""}>${String(v).replace(".", ",")}x</option>`).join("")}</select></label>
        <button class="chip" id="met">${I.metro} Metrónomo</button>
        <button class="chip rec" id="rec">${I.mic} Grabar</button>
        <button class="chip" id="proy">${I.pantalla} <span id="proy-t">Pantalla completa</span></button>
      </div></div></div>`;
  const raiz = $(".rep"), letraEl = $("#letra"), est = $("#est");
  const pintarLetra = () => {
    letraEl.innerHTML = c.letra && c.letra.lineas.length ? c.letra.lineas.map((l, i) => `<p data-i="${i}">${esc(l.texto)}</p>`).join("")
      : `<p class="sin">Esta canción todavía no tiene letra. Toque ${"⋯"} arriba para escribirla.</p>`; ult = -2;
  };
  const ac = () => pista.acordes;
  const pintarTono = () => {
    const a = ac();
    const nombre = a && a.tono ? `${acorde({ raiz: a.tono.raiz, cal: "maj" }, a.tono, tr)} ${a.tono.cal === "min" ? "menor" : "mayor"}` : (tr === 0 ? "Tono" : "");
    $("#tv").textContent = nombre + (tr !== 0 ? ` ${tr > 0 ? "+" : "−"}${Math.abs(tr)}` : "");
    ultAc = -2;
  };
  const cargar = async (mantener) => {
    est.textContent = "Cargando…";
    const b = await origen.blob(`${c.id}/${pista.clave}`);
    if (!b) { est.textContent = "Falta el audio de esta canción. Vuelva a agregar el paquete."; return; }
    await m.cargar(b, mantener); $("#tt").textContent = mmss(m.dur); est.textContent = ""; pintarTono();
  };
  m.alTerminar = () => { $("#pp").innerHTML = I.play; if (rec) pararRec(); };
  pintarLetra(); await cargar(false);

  $("#pp").onclick = () => { if (m.sonando) m.pausa(); else m.play(); $("#pp").innerHTML = m.sonando ? I.pausa : I.play; };
  $("#pos").oninput = (e) => m.ir((e.target.value / 1000) * m.dur);
  $("#vel").onchange = (e) => m.velocidad(+e.target.value);
  if (sinVoz) $("#voz").onclick = async (e) => { pista = pista === sinVoz ? conVoz : sinVoz; e.currentTarget.classList.toggle("on", pista !== sinVoz); await cargar(true); $("#pp").innerHTML = m.sonando ? I.pausa : I.play; };
  $("#vac").onclick = (e) => { const on = raiz.classList.toggle("sin-acordes"); e.currentTarget.classList.toggle("on", !on); fijar("veracordes", on ? "0" : "1"); };
  let hT = 0;
  const cambiarTono = (d) => { tr = Math.max(-6, Math.min(6, tr + d)); pintarTono(); clearTimeout(hT); hT = setTimeout(async () => { if (tr !== 0) est.textContent = "Cambiando el tono…"; try { await m.tono(tr); } catch (_) { aviso("No se pudo cambiar el tono en este teléfono.", "error"); tr = 0; await m.tono(0); pintarTono(); } est.textContent = ""; $("#pp").innerHTML = m.sonando ? I.pausa : I.play; }, 500); };
  $("#tm").onclick = () => cambiarTono(-1); $("#tp").onclick = () => cambiarTono(1);
  let metro = false;
  const clic = () => { const x = m.contexto(), o = x.createOscillator(), g = x.createGain(); o.frequency.value = 1200; g.gain.setValueAtTime(0.35, x.currentTime); g.gain.exponentialRampToValueAtTime(0.001, x.currentTime + 0.05); o.connect(g).connect(x.destination); o.start(); o.stop(x.currentTime + 0.06); };
  $("#met").onclick = (e) => { if (!ac()) { aviso("Esta canción no trae el ritmo detectado."); return; } metro = !metro; e.currentTarget.classList.toggle("on", metro); if (metro) m.contexto(); };
  $("#proy").onclick = async () => {
    const on = raiz.classList.toggle("proyectar"); $("#proy-t").textContent = on ? "Salir" : "Pantalla completa";
    try { if (on && raiz.requestFullscreen) await raiz.requestFullscreen(); else if (!on && document.fullscreenElement) await document.exitFullscreen(); } catch (_) { /* en iPhone basta el modo de la app */ }
    try { if (on && navigator.wakeLock) raiz._wl = await navigator.wakeLock.request("screen"); else if (raiz._wl) { raiz._wl.release(); raiz._wl = null; } } catch (_) { /* nada */ }
  };
  document.onfullscreenchange = () => { if (!document.fullscreenElement && raiz.classList.contains("proyectar")) { raiz.classList.remove("proyectar"); $("#proy-t").textContent = "Pantalla completa"; } };

  /* grabar la voz mientras suena la música */
  const pararRec = () => { if (rec && rec.mr.state !== "inactive") rec.mr.stop(); };
  $("#rec").onclick = async (e) => {
    const b = e.currentTarget;
    if (rec) { pararRec(); m.pausa(); $("#pp").innerHTML = I.play; return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (_) { aviso("No pude usar el micrófono. Revise el permiso del micrófono para esta app.", "error"); return; }
    const tipo = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    let mr; try { mr = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined); } catch (_) { stream.getTracks().forEach((x) => x.stop()); aviso("Este teléfono no permite grabar desde la app.", "error"); return; }
    const partes = [], t0 = Date.now();
    mr.ondataavailable = (ev) => ev.data.size && partes.push(ev.data);
    mr.onstop = async () => {
      stream.getTracks().forEach((x) => x.stop()); rec = null; b.classList.remove("on"); b.innerHTML = `${I.mic} Grabar`;
      const blob = new Blob(partes, { type: mr.mimeType || tipo || "audio/webm" });
      await origen.ponerToma({ cancion: c.id, titulo: c.titulo, fecha: Date.now(), dur: (Date.now() - t0) / 1000, blob });
      aviso("Grabación guardada. Está en ⋯ → Mis grabaciones.");
    };
    rec = { mr }; mr.start(1000); b.classList.add("on"); b.innerHTML = `${I.mic} Detener`;
    if (sinVoz && pista !== sinVoz) { pista = sinVoz; $("#voz").classList.remove("on"); await cargar(false); }
    m.ir(0); m.play(); $("#pp").innerHTML = I.pausa;
  };

  $("#volver").onclick = () => (location.hash = "");
  $("#menu").onclick = () => hoja(`<h2>${esc(c.titulo)}</h2>
    <button class="op" id="o-letra">${I.lapiz} Escribir o corregir la letra</button>
    <button class="op" id="o-tomas">${I.mic} Mis grabaciones</button>
    <button class="op peligro" id="o-borrar">${I.papelera} Quitar del teléfono</button>
    <button class="op" id="o-no">${I.cerrar} Cerrar</button>`, (h, cerrar) => {
    $("#o-no", h).onclick = cerrar;
    $("#o-tomas", h).onclick = () => { cerrar(); location.hash = "#grabaciones"; };
    $("#o-borrar", h).onclick = () => { cerrar(); hoja(`<h2>¿Quitar «${esc(c.titulo)}» del teléfono?</h2><p class="nota">En el computador sigue guardada. Puede volver a agregarla con un paquete.</p><div class="fila" style="margin-top:16px"><button class="boton" id="n">Cancelar</button><button class="boton prin" id="s">Sí, quitar</button></div>`,
      (h2, c2) => { $("#n", h2).onclick = c2; $("#s", h2).onclick = async () => { c2(); await origen.borrar(c); location.hash = ""; }; }); };
    $("#o-letra", h).onclick = () => { cerrar(); hoja(`<h2>Letra</h2><p class="nota">Una línea por renglón. Los tiempos de cada línea se mantienen.</p><div class="campo"><textarea id="lt" rows="12">${esc(c.letra ? c.letra.lineas.map((l) => l.texto).join("\n") : "")}</textarea></div><div class="fila"><button class="boton" id="n">Cancelar</button><button class="boton prin" id="s">Guardar</button></div>`,
      (h2, c2) => { $("#n", h2).onclick = c2; $("#s", h2).onclick = async () => {
        const lineas = $("#lt", h2).value.split("\n").map((x) => x.trim()).filter(Boolean), viejas = c.letra ? c.letra.lineas : [];
        const paso = (m.dur || 180) / (lineas.length + 1);
        c.letra = { lineas: lineas.map((texto, i) => ({ texto, t0: viejas[i] ? viejas[i].t0 : (viejas.length ? viejas[viejas.length - 1].t0 + 4 * (i - viejas.length + 1) : paso * (i + 0.5)) })) };
        c.letraEditada = true; await origen.guardar(c); c2(); pintarLetra(); aviso("Letra guardada en el teléfono.");
      }; }); };
  });

  const bucle = () => {
    if (!vivo) return;
    const t = m.t, a = ac();
    if (a) {
      const i = a.acordes.findIndex((s) => s.t0 <= t && t < s.t1);
      if (i !== ultAc) { ultAc = i; $("#ac").textContent = i >= 0 ? acorde(a.acordes[i], a.tono, tr) : "—"; $("#acs").innerHTML = a.acordes.slice(i + 1).filter((s) => s.raiz != null).slice(0, 3).map((s) => `<span>${esc(acorde(s, a.tono, tr))}</span>`).join(""); }
      if (metro && m.sonando) { if (Math.abs(t - tPrev) > 0.5 || t < tPrev) sig = a.pulsos.findIndex((p) => p >= t); while (sig >= 0 && sig < a.pulsos.length && a.pulsos[sig] <= t + 0.02) { clic(); sig++; } }
    } else if (ultAc !== -1) { ultAc = -1; $("#ac").textContent = "—"; $("#acs").innerHTML = ""; }
    tPrev = t;
    if (c.letra && c.letra.lineas.length) {
      const tl = t - (pista.desfase || 0); let k = -1;
      c.letra.lineas.forEach((l, j) => { if (l.t0 - 0.25 <= tl) k = j; });
      if (k !== ult) { ult = k; $$("p", letraEl).forEach((p) => { const j = +p.dataset.i; p.classList.toggle("ya", j < k); p.classList.toggle("ahora", j === k); });
        const p = $(`p[data-i="${Math.max(0, k)}"]`, letraEl); if (p) letraEl.scrollTo({ top: p.offsetTop - letraEl.clientHeight / 2 + p.clientHeight / 2, behavior: "smooth" }); }
    }
    if (m.dur && document.activeElement !== $("#pos")) $("#pos").value = Math.round((t / m.dur) * 1000);
    $("#ta").textContent = mmss(t);
    requestAnimationFrame(bucle);
  };
  bucle();
  limpiar = () => { vivo = false; pararRec(); m.cerrar(); document.onfullscreenchange = null; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
}

async function vistaGrabaciones() {
  const tomas = (await origen.tomas()).sort((a, b) => b.fecha - a.fecha);
  app.innerHTML = `<header class="barra"><button class="ib" id="volver" aria-label="Volver">${I.atras}</button><h1>Mis grabaciones</h1></header><div class="contenido">
    ${tomas.length ? tomas.map((t) => `<div class="tarjeta"><h3>${esc(t.titulo)}</h3><p class="nota">${new Date(t.fecha).toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" })} · ${mmss(t.dur)}</p>
      <audio controls style="width:100%" src="${URL.createObjectURL(t.blob)}"></audio><div class="fila" style="margin-top:12px"><button class="boton" data-env="${t.n}">${I.compartir} Enviar</button><button class="boton" data-bor="${t.n}">${I.papelera} Borrar</button></div></div>`).join("")
      : `<div class="vacio">${I.mic}<h2>Todavía no hay grabaciones</h2><p>Abra una canción y toque «Grabar» para cantar sobre la música.</p></div>`}
    <p class="nota">La grabación guarda solo su voz. Envíela al computador para juntarla con la música en el Estudio.</p></div>`;
  $("#volver").onclick = () => history.back();
  $$("[data-bor]").forEach((b) => (b.onclick = async () => { await origen.borrarToma(+b.dataset.bor); vistaGrabaciones(); }));
  $$("[data-env]").forEach((b) => (b.onclick = async () => {
    const t = tomas.find((x) => x.n === +b.dataset.env), ext = t.blob.type.includes("mp4") ? "m4a" : "webm";
    const f = new File([t.blob], `${t.titulo} - mi voz.${ext}`, { type: t.blob.type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: t.titulo }); } catch (_) { /* cancelado */ } }
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); }
  }));
}

async function vistaAjustes() {
  let uso = ""; try { const e = await navigator.storage.estimate(); uso = `${(e.usage / 1e6).toFixed(0)} MB usados en este teléfono`; } catch (_) { /* nada */ }
  const seg = (nombre, ops, v) => `<div class="fila">${ops.map(([k, t]) => `<button class="chip ${k === v ? "on" : ""}" data-${nombre}="${k}">${t}</button>`).join("")}</div>`;
  app.innerHTML = `<header class="barra"><button class="ib" id="volver" aria-label="Volver">${I.atras}</button><h1>Ajustes</h1></header><div class="contenido">
    <div class="tarjeta"><h3>Apariencia</h3>${seg("tema", [["oscuro", "Oscuro"], ["claro", "Claro"]], pref("tema", "oscuro"))}</div>
    <div class="tarjeta"><h3>Nombres de los acordes</h3>${seg("not", [["es", "Do Re Mi"], ["en", "C D E"]], pref("notacion", "es"))}</div>
    <div class="tarjeta"><h3>Canciones en la nube</h3><p class="nota">Próximamente: sus canciones se actualizarán solas desde el servidor, sin pasar paquetes.</p></div>
    <p class="nota">${esc(uso)}<br>Ribert Studio para el teléfono, versión ${VERSION}</p></div>`;
  $("#volver").onclick = () => history.back();
  $$("[data-tema]").forEach((b) => (b.onclick = () => { fijar("tema", b.dataset.tema); document.documentElement.dataset.tema = b.dataset.tema; vistaAjustes(); }));
  $$("[data-not]").forEach((b) => (b.onclick = () => { fijar("notacion", b.dataset.not); vistaAjustes(); }));
}

async function ir() {
  if (limpiar) { limpiar(); limpiar = null; }
  const h = location.hash.slice(1);
  try {
    if (h.startsWith("c/")) await vistaCancion(decodeURIComponent(h.slice(2)));
    else if (h === "grabaciones") await vistaGrabaciones();
    else if (h === "ajustes") await vistaAjustes();
    else await vistaBiblioteca();
  } catch (e) { console.error(e); app.innerHTML = `<div class="vacio"><h2>Algo falló</h2><p>${esc(e.message || e)}</p><a class="boton" href="#">Volver</a></div>`; }
}
window.addEventListener("hashchange", ir);
ir();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
