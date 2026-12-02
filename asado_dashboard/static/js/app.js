/* =====================================================================
   Núcleo del frontend: API, formatos es-AR, tablas, gráficos, ciclo de
   actualización automática, tema y navegación. Sin dependencias de red.
   ===================================================================== */
(function () {
  "use strict";
  const A = (window.Asado = {});
  const TZ = "America/Argentina/Buenos_Aires";
  const $ = (s, r = document) => r.querySelector(s);
  const meta = (n) => (document.querySelector(`meta[name="${n}"]`) || {}).content || "";

  A.$ = $;
  A.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  A.root = meta("app-root").replace(/\/$/, "");
  A.csrf = meta("csrf-token");
  A.perms = new Set(meta("app-perms").split(",").filter(Boolean));
  A.can = (p) => A.perms.has(p);
  A.refreshSeconds = Math.max(15, parseInt(meta("app-refresh"), 10) || 60);

  /* ---------------- Formatos ---------------- */
  const nf0 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
  const ars = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ars0 = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
  const isNum = (v) => v !== null && v !== undefined && v !== "" && !isNaN(Number(v));

  A.fmt = {
    int: (v) => (isNum(v) ? nf0.format(Number(v)) : "—"),
    num: (v, d = 2) => (isNum(v) ? (d === 1 ? nf1 : nf2).format(Number(v)) : "—"),
    money: (v) => (isNum(v) ? ars.format(Number(v)) : "—"),
    money0: (v) => (isNum(v) ? ars0.format(Number(v)) : "—"),
    pct: (v) => (isNum(v) ? `${nf1.format(Number(v))} %` : "—"),
    qty: (v, u) => (isNum(v) ? `${nf2.format(Number(v))}${u ? " " + u : ""}` : "—"),
    /* "2026-12-03" -> "03/12/2026" sin corrimientos de zona horaria */
    date(v) {
      if (!v) return "—";
      const s = String(v);
      const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) return `${m[3]}/${m[2]}/${m[1]}`;
      const d = new Date(s);
      if (isNaN(d)) return A.esc(s);
      return d.toLocaleDateString("es-AR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
    },
    datetime(v) {
      if (!v) return "—";
      const d = v instanceof Date ? v : new Date(v);
      if (isNaN(d)) return String(v);
      return d.toLocaleString("es-AR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
    },
    time(d) {
      return (d || new Date()).toLocaleTimeString("es-AR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    },
    weekday(isoDate) {
      const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return "";
      const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 15));
      return d.toLocaleDateString("es-AR", { timeZone: TZ, weekday: "long" });
    },
  };

  A.esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  A.dash = (v) => (v === null || v === undefined || v === "" ? '<span class="muted-dash">—</span>' : A.esc(v));
  A.initials = (name) => {
    const parts = String(name || "?").replace(",", " ").split(/\s+/).filter(Boolean);
    return ((parts[0] || "?")[0] + ((parts[1] || "")[0] || "")).toUpperCase();
  };
  A.person = (name, sub) =>
    `<div class="person"><span class="avatar" aria-hidden="true">${A.esc(A.initials(name))}</span><div><b>${A.esc(name)}</b>${sub ? `<div class="text-3 small">${A.esc(sub)}</div>` : ""}</div></div>`;
  A.norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

  /* Etiquetas de estado: siempre con ícono + texto */
  const TAGS = {
    confirmado: ["tag-ok", "bi-check-circle-fill"], pagado: ["tag-ok", "bi-check-circle-fill"], comprado: ["tag-ok", "bi-bag-check-fill"],
    cubierta: ["tag-ok", "bi-check-circle-fill"], completada: ["tag-ok", "bi-check-circle-fill"],
    pendiente: ["tag-warn", "bi-hourglass-split"], parcial: ["tag-warn", "bi-circle-half"], en_curso: ["tag-info", "bi-arrow-repeat"],
    no_asiste: ["tag-muted", "bi-x-circle"], sin_cuota: ["tag-muted", "bi-dash-circle"],
    no_pago: ["tag-crit", "bi-exclamation-circle-fill"], sin_cubrir: ["tag-crit", "bi-exclamation-triangle-fill"],
    otro: ["tag-muted", "bi-question-circle"], alta: ["tag-serious", "bi-exclamation-triangle-fill"],
    media: ["tag-warn", "bi-exclamation-circle"], baja: ["tag-info", "bi-info-circle"], critica: ["tag-crit", "bi-exclamation-octagon-fill"],
  };
  A.tag = (key, label) => {
    const [cls, ico] = TAGS[key] || TAGS.otro;
    return `<span class="tag ${cls}"><i class="bi ${ico}" aria-hidden="true"></i>${A.esc(label)}</span>`;
  };

  /* Anchos y colores dinámicos sin estilos en línea (compatible con CSP) */
  A.applyDyn = (root = document) => {
    A.$$("[data-w]", root).forEach((el) => { el.style.width = Math.max(0, Math.min(100, Number(el.dataset.w) || 0)) + "%"; });
    A.$$("[data-bg]", root).forEach((el) => { el.style.background = el.dataset.bg; });
  };
  A.bar = (pct, cls = "") => `<div class="progress" role="progressbar" aria-valuenow="${Math.round(pct || 0)}" aria-valuemin="0" aria-valuemax="100"><div class="progress-bar ${cls}" data-w="${pct || 0}"></div></div>`;
  A.na = (titulo, motivo) =>
    `<div class="na-box"><i class="bi bi-database-x" aria-hidden="true"></i><b>${A.esc(titulo || "Dato no disponible")}</b>${motivo ? `<small>${A.esc(motivo)}</small>` : ""}</div>`;
  A.set = (sel, html) => { const el = typeof sel === "string" ? $(sel) : sel; if (el) { el.innerHTML = html; A.applyDyn(el); } };

  /* ---------------- API ---------------- */
  class ApiError extends Error {
    constructor(code, message, status, extra) { super(message); this.code = code; this.status = status; this.extra = extra || {}; }
  }
  A.ApiError = ApiError;

  A.api = async function (path, opts = {}) {
    const { fresh = false, method = "GET", body } = opts;
    let url = `${A.root}/api/${path}`;
    if (fresh) url += (url.includes("?") ? "&" : "?") + "fresh=1";
    const headers = { Accept: "application/json" };
    if (body !== undefined) { headers["Content-Type"] = "application/json"; headers["X-CSRF-Token"] = A.csrf; }
    let res;
    try {
      res = await fetch(url, { method, headers, credentials: "same-origin", body: body !== undefined ? JSON.stringify(body) : undefined, cache: "no-store" });
    } catch (e) {
      throw new ApiError("SIN_CONEXION", "No se pudo contactar al servidor del tablero. Verificá la conexión a la red.");
    }
    if (res.status === 401) {
      location.href = `${A.root}/login?next=${encodeURIComponent(location.pathname)}`;
      throw new ApiError("NO_AUTENTICADO", "Sesión vencida.", 401);
    }
    let json;
    try { json = await res.json(); } catch (e) { throw new ApiError("RESPUESTA_INVALIDA", "El servidor respondió de forma inesperada.", res.status); }
    if (!json.ok) throw new ApiError(json.error.codigo, json.error.mensaje, res.status, json.error);
    A.lastMeta = json.meta;
    return json.data;
  };

  /* ---------------- Toasts ---------------- */
  A.toast = (msg, type = "ok") => {
    const el = document.createElement("div");
    el.className = "toast-x" + (type === "err" ? " err" : "");
    el.setAttribute("role", type === "err" ? "alert" : "status");
    el.textContent = msg;
    $("#toasts").appendChild(el);
    setTimeout(() => el.remove(), 5000);
  };

  /* ---------------- CSV (Excel es-AR) ---------------- */
  A.csv = (filename, columns, rows, dataset) => {
    if (!A.can("exportar")) { A.toast("Tu perfil no permite exportar.", "err"); return; }
    const cell = (v) => {
      if (v === null || v === undefined) return "";
      if (typeof v === "number") return String(v).replace(".", ",");
      let s = String(v).replace(/\r?\n/g, " ");
      if (/^[=+\-@]/.test(s)) s = "'" + s; // evita inyección de fórmulas en Excel
      return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [columns.map((c) => cell(c.label)).join(";")];
    rows.forEach((r) => lines.push(columns.map((c) => cell(typeof c.value === "function" ? c.value(r) : r[c.key])).join(";")));
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const stamp = new Date().toLocaleDateString("es-AR", { timeZone: TZ }).replace(/\//g, "-");
    a.download = `${filename}_${stamp}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    A.api("auditoria/exportacion", { method: "POST", body: { dataset: dataset || filename, filas: rows.length } }).catch(() => {});
    A.toast(`Exportadas ${rows.length} filas a CSV.`);
  };

  /* ---------------- Tabla con búsqueda, orden, filtros y paginación ---------------- */
  class Table {
    constructor(el, { columns, pageSize = 10, empty = "Sin resultados", footer = null, rowClass = null }) {
      this.el = typeof el === "string" ? $(el) : el;
      this.columns = columns; this.pageSize = pageSize; this.empty = empty; this.footer = footer; this.rowClass = rowClass;
      this.rows = []; this.filtered = []; this.page = 1; this.sortKey = null; this.sortDir = 1; this.filterFn = null; this.query = "";
      this.uid = "t" + Math.random().toString(36).slice(2, 8);
    }
    setRows(rows) { this.rows = rows || []; this.apply(false); }
    setFilter(fn) { this.filterFn = fn; this.apply(true); }
    search(q) { this.query = A.norm(q); this.apply(true); }
    apply(resetPage) {
      const q = this.query;
      let out = this.rows.filter((r) => !this.filterFn || this.filterFn(r));
      if (q) {
        out = out.filter((r) => this.columns.some((c) => c.search !== false && A.norm(c.text ? c.text(r) : r[c.key]).includes(q)));
      }
      if (this.sortKey) {
        const col = this.columns.find((c) => c.key === this.sortKey);
        const get = col && col.sortValue ? col.sortValue : (r) => r[this.sortKey];
        out = out.slice().sort((a, b) => {
          const x = get(a), y = get(b);
          if (x === y) return 0;
          if (x === null || x === undefined || x === "") return 1;
          if (y === null || y === undefined || y === "") return -1;
          if (typeof x === "number" && typeof y === "number") return (x - y) * this.sortDir;
          return String(x).localeCompare(String(y), "es", { numeric: true, sensitivity: "base" }) * this.sortDir;
        });
      }
      this.filtered = out;
      if (resetPage) this.page = 1;
      const pages = Math.max(1, Math.ceil(out.length / this.pageSize));
      if (this.page > pages) this.page = pages;
      this.render();
    }
    render() {
      const start = (this.page - 1) * this.pageSize;
      const pageRows = this.filtered.slice(start, start + this.pageSize);
      const head = this.columns.map((c) => {
        const sorted = this.sortKey === c.key;
        const aria = sorted ? ` aria-sort="${this.sortDir === 1 ? "ascending" : "descending"}"` : "";
        const ico = sorted ? (this.sortDir === 1 ? "bi-sort-up" : "bi-sort-down") : "bi-arrow-down-up";
        const inner = c.sort === false
          ? `<span class="th-static">${A.esc(c.label)}</span>`
          : `<button type="button" data-sort="${A.esc(c.key)}">${A.esc(c.label)} <i class="bi ${ico} sort-ico" aria-hidden="true"></i></button>`;
        return `<th scope="col" class="${c.num ? "num" : ""}"${aria}>${inner}</th>`;
      }).join("");
      const body = pageRows.length
        ? pageRows.map((r) => `<tr class="${this.rowClass ? this.rowClass(r) : ""}">${this.columns.map((c) => `<td class="${c.num ? "num" : ""} ${c.cls || ""}">${c.render ? c.render(r) : A.dash(r[c.key])}</td>`).join("")}</tr>`).join("")
        : `<tr><td class="empty" colspan="${this.columns.length}"><i class="bi bi-search"></i> ${A.esc(this.empty)}</td></tr>`;
      const foot = this.footer ? `<tfoot>${this.footer(this.filtered)}</tfoot>` : "";
      const pages = Math.max(1, Math.ceil(this.filtered.length / this.pageSize));
      const from = this.filtered.length ? start + 1 : 0;
      const to = Math.min(start + this.pageSize, this.filtered.length);
      let pager = `<button type="button" data-page="${this.page - 1}" ${this.page <= 1 ? "disabled" : ""} aria-label="Página anterior"><i class="bi bi-chevron-left"></i></button>`;
      const span = [];
      for (let p = 1; p <= pages; p++) if (p === 1 || p === pages || Math.abs(p - this.page) <= 1) span.push(p);
      let prev = 0;
      span.forEach((p) => { if (p - prev > 1) pager += `<span class="px-1">…</span>`; pager += `<button type="button" data-page="${p}" class="${p === this.page ? "active" : ""}" aria-label="Página ${p}">${p}</button>`; prev = p; });
      pager += `<button type="button" data-page="${this.page + 1}" ${this.page >= pages ? "disabled" : ""} aria-label="Página siguiente"><i class="bi bi-chevron-right"></i></button>`;
      this.el.innerHTML = `
        <div class="table-wrap"><table class="dt"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>
        <div class="table-foot">
          <span>Mostrando <b>${from}–${to}</b> de <b>${this.filtered.length}</b>${this.filtered.length !== this.rows.length ? ` (filtrado de ${this.rows.length})` : ""}</span>
          <label class="d-flex align-items-center gap-1"><span class="visually-hidden">Filas por página</span>
            <select class="form-select form-select-sm" data-size>${[10, 25, 50, 100].map((n) => `<option ${n === this.pageSize ? "selected" : ""}>${n}</option>`).join("")}</select> por página</label>
          <div class="pager">${pager}</div>
        </div>`;
      A.applyDyn(this.el);
      this.el.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
        const k = b.dataset.sort;
        if (this.sortKey === k) this.sortDir = -this.sortDir; else { this.sortKey = k; this.sortDir = 1; }
        this.apply(false);
      }));
      this.el.querySelectorAll("[data-page]").forEach((b) => b.addEventListener("click", () => { this.page = Number(b.dataset.page); this.render(); }));
      this.el.querySelector("[data-size]").addEventListener("change", (e) => { this.pageSize = Number(e.target.value); this.apply(true); });
    }
  }
  A.Table = Table;

  /* ---------------- Gráficos (Chart.js, re-render al cambiar de tema) ---------------- */
  const charts = new Map();
  A.cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  A.series = () => ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"].map(A.cssVar);
  A.chart = (canvasId, build) => {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !window.Chart) return null;
    const prev = charts.get(canvasId);
    if (prev) prev.chart.destroy();
    const C = window.Chart;
    C.defaults.font.family = getComputedStyle(document.body).fontFamily;
    C.defaults.color = A.cssVar("--text-2");
    C.defaults.borderColor = A.cssVar("--grid");
    C.defaults.plugins.tooltip.backgroundColor = A.cssVar("--surface");
    C.defaults.plugins.tooltip.titleColor = A.cssVar("--text");
    C.defaults.plugins.tooltip.bodyColor = A.cssVar("--text-2");
    C.defaults.plugins.tooltip.borderColor = A.cssVar("--border");
    C.defaults.plugins.tooltip.borderWidth = 1;
    C.defaults.plugins.tooltip.padding = 10;
    C.defaults.plugins.tooltip.cornerRadius = 10;
    C.defaults.animation.duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 700;
    const chart = new C(canvas, build());
    charts.set(canvasId, { chart, build });
    return chart;
  };
  const rebuildCharts = () => charts.forEach((v, id) => A.chart(id, v.build));

  /* ---------------- Tema ---------------- */
  const themeBtn = $("#themeBtn");
  const currentTheme = () => document.documentElement.getAttribute("data-theme") || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const paintThemeIcon = () => { if (themeBtn) themeBtn.innerHTML = currentTheme() === "dark" ? '<i class="bi bi-sun"></i>' : '<i class="bi bi-moon-stars"></i>'; };
  if (themeBtn) {
    paintThemeIcon();
    themeBtn.addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("asado-theme", next); } catch (e) { /* sin almacenamiento */ }
      paintThemeIcon();
      rebuildCharts();
    });
  }

  /* ---------------- Menú lateral ---------------- */
  if (document.documentElement.classList.contains("pre-collapsed")) document.body.classList.add("sidebar-collapsed");
  const collapseBtn = $("#collapseBtn");
  if (collapseBtn) collapseBtn.addEventListener("click", () => {
    const c = document.body.classList.toggle("sidebar-collapsed");
    try { localStorage.setItem("asado-sidebar", c ? "collapsed" : "open"); } catch (e) { /* noop */ }
    setTimeout(rebuildCharts, 260);
  });
  const menuToggle = $("#menuToggle");
  if (menuToggle) menuToggle.addEventListener("click", (e) => { e.stopPropagation(); document.body.classList.toggle("sidebar-open"); });
  document.addEventListener("click", (e) => {
    if (document.body.classList.contains("sidebar-open") && !e.target.closest("#sidebar")) document.body.classList.remove("sidebar-open");
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.body.classList.remove("sidebar-open"); });

  /* ---------------- Evento y cuenta regresiva ---------------- */
  A.evento = null;
  A.eventStart = () => {
    const ev = A.evento;
    if (!ev || !ev.fecha) return null;
    const hora = ev.hora_inicio || "00:00";
    // Argentina no aplica horario de verano: UTC-03:00 fijo.
    const d = new Date(`${String(ev.fecha).slice(0, 10)}T${hora}:00-03:00`);
    return isNaN(d) ? null : d;
  };
  A.eventEnd = () => {
    const s = A.eventStart();
    if (!s) return null;
    const ev = A.evento;
    if (ev.hora_fin) {
      let e = new Date(`${String(ev.fecha).slice(0, 10)}T${ev.hora_fin}:00-03:00`);
      if (e <= s) e = new Date(e.getTime() + 86400000); // termina pasada la medianoche
      return e;
    }
    return new Date(s.getTime() + 6 * 3600000);
  };
  A.countdownParts = () => {
    const s = A.eventStart();
    if (!s) return null;
    const now = Date.now();
    const end = A.eventEnd();
    if (now >= end.getTime()) return { estado: "fin" };
    if (now >= s.getTime()) return { estado: "en_curso" };
    let diff = Math.floor((s.getTime() - now) / 1000);
    const d = Math.floor(diff / 86400); diff -= d * 86400;
    const h = Math.floor(diff / 3600); diff -= h * 3600;
    const m = Math.floor(diff / 60); const sec = diff - m * 60;
    return { estado: "faltan", d, h, m, s: sec };
  };
  const pad = (n) => String(n).padStart(2, "0");
  function tickCountdown() {
    const p = A.countdownParts();
    const mini = $("#cdMini");
    if (mini) {
      if (!p) mini.textContent = "—";
      else if (p.estado === "fin") mini.textContent = "Finalizado";
      else if (p.estado === "en_curso") mini.textContent = "¡En marcha!";
      else mini.textContent = p.d > 0 ? `${p.d}d ${pad(p.h)}h ${pad(p.m)}m` : `${pad(p.h)}:${pad(p.m)}:${pad(p.s)}`;
    }
    document.dispatchEvent(new CustomEvent("asado:tick", { detail: p }));
  }
  async function loadEvento(fresh) {
    try {
      const ev = await A.api("evento", { fresh });
      if (!ev) return;
      A.evento = ev;
      $("#evNombre").textContent = ev.nombre || "Asado de fin de año";
      const wd = A.fmt.weekday(ev.fecha);
      $("#evFecha").textContent = `${wd ? wd.charAt(0).toUpperCase() + wd.slice(1) + " " : ""}${A.fmt.date(ev.fecha)}`;
      $("#evLugar").textContent = ev.lugar || "Lugar a confirmar";
      $("#evHora").textContent = [ev.hora_inicio ? `Desde ${ev.hora_inicio}` : null, ev.cena ? `cena ${ev.cena}` : null].filter(Boolean).join(" · ") || "Horario a confirmar";
      tickCountdown();
    } catch (e) { /* el encabezado queda con "—"; el error se informa en la página */ }
  }

  /* ---------------- Ciclo de carga y actualización ---------------- */
  let loader = null, lastOk = null, lastAttempt = 0, loading = false, loadedOnce = false;
  const refreshBtn = $("#refreshBtn");

  function showPageError(err) {
    const box = $("#pageError");
    const msg = A.esc(err.message || "Error desconocido");
    const noPerm = err.status === 403;
    box.innerHTML = `<div class="card-x error-state">
      <div class="ico"><i class="bi ${noPerm ? "bi-lock" : "bi-plug"}"></i></div>
      <h2>${noPerm ? "Acceso restringido" : "No pudimos obtener los datos"}</h2>
      <p>${msg}</p>
      ${noPerm ? "" : `<p class="small text-3">Código: ${A.esc(err.code || "-")}. No se muestran datos de reemplazo: lo que ves en pantalla siempre proviene de la base de datos.</p>
      <button class="btn btn-brand" type="button" id="retryBtn"><i class="bi bi-arrow-clockwise"></i> Reintentar</button>`}
    </div>`;
    box.hidden = false;
    $("#pageBody").hidden = true;
    const r = $("#retryBtn"); if (r) r.addEventListener("click", () => run(true));
  }

  async function run(fresh) {
    if (!loader || loading) return;
    loading = true; lastAttempt = Date.now();
    if (refreshBtn) refreshBtn.querySelector("i").classList.add("spin");
    try {
      await loader({ fresh });
      lastOk = new Date(); loadedOnce = true;
      $("#pageError").hidden = true; $("#pageBody").hidden = false;
      $("#updDot").className = "dot";
      $("#updTime").textContent = A.fmt.time(lastOk);
    } catch (err) {
      console.error(err);
      if (err.code === "NO_AUTENTICADO") return;
      $("#updDot").className = "dot err";
      if (!loadedOnce && !err.soft) showPageError(err);
      else if (!loadedOnce) $("#updTime").textContent = "con errores";
      else A.toast(`No se pudo actualizar: ${err.message} Los datos en pantalla son de las ${A.fmt.time(lastOk)}.`, "err");
    } finally {
      loading = false;
      if (refreshBtn) refreshBtn.querySelector("i").classList.remove("spin");
    }
  }

  A.page = (fn) => { loader = fn; };
  A.reload = (fresh = true) => run(fresh);

  document.addEventListener("DOMContentLoaded", async () => {
    await loadEvento(false);
    run(false);
    setInterval(() => {
      tickCountdown();
      const elapsed = (Date.now() - lastAttempt) / 1000;
      const left = Math.max(0, Math.ceil(A.refreshSeconds - elapsed));
      const next = $("#updNext");
      if (next) next.textContent = document.hidden ? "en pausa" : `próxima en ${left}s`;
      if (!document.hidden && elapsed >= A.refreshSeconds && !loading) { loadEvento(false); run(false); }
    }, 1000);
    if (refreshBtn) refreshBtn.addEventListener("click", () => { loadEvento(true); run(true); });
  });
})();
