/* Página 05 — Compras y calculadora de alimentos */
(function () {
  "use strict";
  const A = window.Asado, F = A.fmt;
  const STORE_KEY = "asado-calculadora-v1";
  let data = null, calcBase = null, calc = null;

  /* ---------------- Tabla de compras (datos de la base) ---------------- */
  const table = new A.Table("#tabla", {
    pageSize: 25,
    columns: [
      { key: "producto", label: "Producto", render: (r) => `<b>${A.esc(r.producto)}</b>${r.presentacion ? `<div class="text-3 small">${A.esc(r.presentacion)}</div>` : ""}` },
      { key: "categoria", label: "Categoría" },
      { key: "momento", label: "Momento" },
      { key: "cantidad", label: "Cantidad", num: true, render: (r) => F.num(r.cantidad) },
      { key: "unidad", label: "Unidad" },
      { key: "responsable", label: "Responsable", render: (r) => (r.responsable ? A.esc(r.responsable) : `<span class="tag tag-crit"><i class="bi bi-person-exclamation"></i>A definir</span>`) },
      { key: "estado", label: "Estado", render: (r) => A.tag(r.estado_clave, r.estado) },
      { key: "precio_unitario", label: "Precio unit.", num: true, render: (r) => (r.precio_unitario === null ? A.dash(null) : F.money(r.precio_unitario)) },
      { key: "costo_estimado", label: "Costo estimado", num: true, render: (r) => (r.costo_estimado === null ? A.dash(null) : F.money(r.costo_estimado)) },
      { key: "cantidad_comprada", label: "Comprado", num: true, render: (r) => (r.cantidad_comprada === null || r.cantidad_comprada === undefined ? A.dash(null) : F.num(r.cantidad_comprada)) },
    ],
    footer: (rows) => {
      const conCosto = rows.filter((r) => r.costo_estimado !== null && r.costo_estimado !== undefined);
      const total = conCosto.reduce((s, r) => s + Number(r.costo_estimado), 0);
      return `<tr><td colspan="8">${rows.length} producto(s) · ${rows.filter((r) => r.estado_clave === "comprado").length} comprados</td><td class="num">${conCosto.length ? F.money(total) : "—"}</td><td></td></tr>`;
    },
  });

  function fill(sel, values, label) {
    const el = A.$(sel), cur = el.value;
    el.innerHTML = `<option value="">${label}</option>` + values.map((v) => `<option ${v === cur ? "selected" : ""}>${A.esc(v)}</option>`).join("");
  }
  const uniq = (arr) => [...new Set(arr.filter((x) => x !== null && x !== undefined && x !== ""))].sort((a, b) => String(a).localeCompare(String(b), "es"));
  function applyFilters() {
    const m = A.$("#fMomento").value, c = A.$("#fCat").value, e = A.$("#fEstado").value, r = A.$("#fResp").value;
    table.setFilter((x) => (!m || x.momento === m) && (!c || x.categoria === c) && (!e || x.estado === e) && (!r || (r === "sin" ? !x.responsable : !!x.responsable)));
  }
  ["#fMomento", "#fCat", "#fEstado", "#fResp"].forEach((s) => A.$(s).addEventListener("change", applyFilters));
  A.$("#q").addEventListener("input", (e) => table.search(e.target.value));

  function printOnly(id) {
    document.body.classList.add("print-sel");
    A.$$("[data-print]").forEach((el) => el.classList.toggle("print-on", el.id === id));
    window.print();
    setTimeout(() => { document.body.classList.remove("print-sel"); A.$$("[data-print]").forEach((el) => el.classList.remove("print-on")); }, 500);
  }
  A.$("#printListBtn").addEventListener("click", () => printOnly("listaCard"));
  A.$("#calcPrint").addEventListener("click", () => printOnly("calcCard"));
  const exp = A.$("#exportBtn");
  if (exp) exp.addEventListener("click", () => A.csv("lista_compras", [
    { label: "Momento", key: "momento" }, { label: "Categoría", key: "categoria" }, { label: "Producto", key: "producto" },
    { label: "Presentación", key: "presentacion" }, { label: "Cantidad", key: "cantidad" }, { label: "Unidad", key: "unidad" },
    { label: "Responsable", key: "responsable" }, { label: "Estado", key: "estado" }, { label: "Precio unitario", key: "precio_unitario" },
    { label: "Costo estimado", key: "costo_estimado" }, { label: "Cantidad comprada", key: "cantidad_comprada" },
  ], table.filtered, "compras"));

  /* ---------------- Calculadora (simulación local) ---------------- */
  function loadSaved() {
    try { const s = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); return s && Array.isArray(s.items) ? s : null; } catch (e) { return null; }
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(calc)); } catch (e) { /* sin almacenamiento */ } }

  function initCalc(base, force) {
    calcBase = base;
    const saved = force ? null : loadSaved();
    const comensales = saved ? saved.comensales : base.personas_actuales || base.base_personas;
    calc = saved || {
      comensales,
      // cantidad por persona (en la unidad del ítem) a partir de la distribución orientativa
      items: base.items.map((it) => ({ ...it, porPersona: it.cantidad / base.base_personas, precio: it.precio })),
    };
    renderCalc();
  }

  const guideFor = (grupo) => (calcBase && calcBase.guias[grupo]) || null;

  function renderCalc() {
    const n = Math.max(1, Number(calc.comensales) || 1);
    A.$("#comensales").value = n;
    const hint = calcBase.personas_actuales ? `Confirmados con acompañantes según la base: ${calcBase.personas_actuales}.` : "Sin dato de personas confirmadas: se usa la base orientativa.";
    A.$("#dinHint").textContent = `${hint} Distribución orientativa calculada para ${calcBase.base_personas} personas.`;
    const groups = {};
    calc.items.forEach((it, idx) => (groups[it.grupo] = groups[it.grupo] || []).push({ it, idx }));
    let html = `<div class="calc-row head"><span>Producto</span><span class="text-end">Por persona</span><span class="text-end">Cantidad total</span><span class="text-end">Precio unitario</span><span class="text-end">Subtotal</span></div>`;
    let totalCost = 0, sinPrecio = 0;
    Object.entries(groups).forEach(([grupo, rows]) => {
      const g = guideFor(grupo);
      let gramos = 0;
      rows.forEach(({ it }) => { if (it.unidad === "kg") gramos += it.porPersona * 1000; });
      const porciones = rows.reduce((s, { it }) => s + (it.unidad !== "kg" ? it.porPersona : 0), 0);
      const valor = g && g.unidad.startsWith("g") ? gramos : porciones;
      const fuera = g && (valor < g.min * 0.99 || valor > g.max * 1.01); // tolerancia 1 %
      html += `<div class="calc-group d-flex flex-wrap justify-content-between gap-2"><span>${A.esc(grupo)}</span>${g ? `<span class="guide ${fuera ? "out-range" : ""}">${fuera ? '<i class="bi bi-exclamation-triangle"></i> ' : '<i class="bi bi-check2"></i> '}${F.num(valor, 2)} ${A.esc(g.unidad)} · sugerido ${F.num(g.min)}–${F.num(g.max)}${g.nota ? " · " + A.esc(g.nota) : ""}</span>` : ""}</div>`;
      rows.forEach(({ it, idx }) => {
        const discreto = it.unidad !== "kg";
        const total = discreto ? Math.ceil(it.porPersona * n - 1e-9) : it.porPersona * n; // unidades/porciones enteras
        const precio = it.precio === null || it.precio === undefined || it.precio === "" ? null : Number(it.precio);
        const sub = precio === null ? null : total * precio;
        if (sub === null) sinPrecio++; else totalCost += sub;
        const pp = it.unidad === "kg" ? `${F.int(it.porPersona * 1000)} g` : `${F.num(it.porPersona, 2)} ${A.esc(it.unidad)}`;
        html += `<div class="calc-row"><span><b>${A.esc(it.producto)}</b><br><small class="text-3">${A.esc(it.momento)}</small></span>
          <span class="out">${pp}</span>
          <label class="m-0"><span class="visually-hidden">Cantidad total de ${A.esc(it.producto)} (${A.esc(it.unidad)})</span><div class="input-group input-group-sm"><input class="form-control" type="number" min="0" step="${discreto ? 1 : 0.1}" data-qty="${idx}" value="${Number(total.toFixed(2))}"><span class="input-group-text">${A.esc(it.unidad)}</span></div></label>
          <label class="m-0"><span class="visually-hidden">Precio unitario de ${A.esc(it.producto)}</span><div class="input-group input-group-sm"><span class="input-group-text">$</span><input class="form-control" type="number" min="0" step="1" placeholder="Precio" data-price="${idx}" value="${precio === null ? "" : precio}"></div></label>
          <span class="out">${sub === null ? '<span class="text-3">sin precio</span>' : F.money(sub)}</span></div>`;
      });
    });
    A.set("#calc", html);
    const kg = calc.items.reduce((s, it) => s + (it.unidad === "kg" ? it.porPersona * n : 0), 0);
    const kpi = (label, value, icon, tone = "") => `<div class="kpi"><div class="k-top"><span class="k-label">${label}</span><span class="k-icon ${tone}"><i class="bi ${icon}"></i></span></div><div class="k-value money">${value}</div></div>`;
    A.set("#calcKpis", [
      kpi("Kilos a comprar", `${F.num(kg, 1)} kg`, "bi-box-seam", "orange"),
      kpi("Presupuesto simulado", totalCost ? F.money0(totalCost) : "—", "bi-cash-stack", "gold"),
      kpi("Por persona", totalCost ? F.money0(totalCost / n) : "—", "bi-person"),
    ].join("") + (sinPrecio ? `<small class="text-3">${sinPrecio} producto(s) sin precio: cargalos para completar el presupuesto.</small>` : ""));

    A.$$("[data-qty]").forEach((inp) => inp.addEventListener("change", () => {
      const it = calc.items[Number(inp.dataset.qty)];
      const v = Math.max(0, Number(String(inp.value).replace(",", ".")) || 0);
      it.porPersona = v / n; save(); renderCalc();
    }));
    A.$$("[data-price]").forEach((inp) => inp.addEventListener("change", () => {
      const it = calc.items[Number(inp.dataset.price)];
      const raw = String(inp.value).trim();
      it.precio = raw === "" ? null : Math.max(0, Number(raw.replace(",", ".")) || 0); save(); renderCalc();
    }));
  }

  function setDiners(v) { calc.comensales = Math.min(500, Math.max(1, Math.round(Number(v) || 1))); save(); renderCalc(); }
  A.$("#comensales").addEventListener("change", (e) => setDiners(e.target.value));
  A.$("#dinMinus").addEventListener("click", () => setDiners(calc.comensales - 1));
  A.$("#dinPlus").addEventListener("click", () => setDiners(calc.comensales + 1));
  A.$("#dinReal").addEventListener("click", () => { if (calcBase.personas_actuales) setDiners(calcBase.personas_actuales); else A.toast("No hay dato de confirmados disponible.", "err"); });
  A.$("#calcReset").addEventListener("click", () => { try { localStorage.removeItem(STORE_KEY); } catch (e) { /* noop */ } initCalc(calcBase, true); A.toast("Calculadora restablecida a los valores orientativos."); });
  const cexp = A.$("#calcExport");
  if (cexp) cexp.addEventListener("click", () => {
    const n = calc.comensales;
    A.csv("simulacion_compras", [
      { label: "Grupo", key: "grupo" }, { label: "Momento", key: "momento" }, { label: "Producto", key: "producto" },
      { label: "Comensales", value: () => n }, { label: "Cantidad", value: (it) => (it.unidad === "kg" ? Number((it.porPersona * n).toFixed(2)) : Math.ceil(it.porPersona * n - 1e-9)) }, { label: "Unidad", key: "unidad" },
      { label: "Precio unitario", value: (it) => (it.precio === null ? "" : Number(it.precio)) },
      { label: "Subtotal", value: (it) => (it.precio === null ? "" : Number(((it.unidad === "kg" ? it.porPersona * n : Math.ceil(it.porPersona * n - 1e-9)) * it.precio).toFixed(2))) },
    ], calc.items, "simulacion_compras");
  });

  /* ---------------- Carga ---------------- */
  let calcReady = false;
  A.page(async ({ fresh }) => {
    try {
      data = await A.api("compras", { fresh });
    } catch (err) {
      // La calculadora funciona aunque la base no responda (no usa datos productivos).
      if (!calcReady) { try { initCalc(await A.api("calculadora"), false); calcReady = true; } catch (e) { /* noop */ } }
      if (err.code !== "NO_AUTENTICADO" && calcReady) {
        A.set("#aviso", `<div class="notice crit"><i class="bi bi-plug"></i><div><b>No se pudieron obtener las compras desde la base.</b> ${A.esc(err.message)} La calculadora sigue disponible porque no depende de la base.</div></div>`);
        if (!data) A.set("#tabla", A.na("Dato no disponible", "Sin conexión con la base de datos."));
        err.soft = true;
      }
      throw err;
    }
    const t = data.totales;
    const kpi = (label, value, icon, tone = "", foot = "") => `<div class="kpi"><div class="k-top"><span class="k-label">${label}</span><span class="k-icon ${tone}"><i class="bi ${icon}"></i></span></div><div class="k-value">${value}</div><div class="k-foot">${foot}</div>${t.pct_comprado !== null && label === "Comprados" ? `<div class="bar" data-w="${t.pct_comprado}"></div>` : ""}</div>`;
    A.set("#kpis", [
      kpi("Productos", F.int(t.productos), "bi-basket2"),
      kpi("Comprados", F.int(t.comprados), "bi-bag-check", "", F.pct(t.pct_comprado)),
      kpi("En curso", F.int(t.en_curso), "bi-arrow-repeat", "gold"),
      kpi("Pendientes", F.int(t.pendientes), "bi-cart-x", t.pendientes ? "alert" : ""),
      kpi("Sin responsable", F.int(t.sin_responsable), "bi-person-exclamation", t.sin_responsable ? "alert" : ""),
      `<div class="kpi${t.costo_estimado === null ? " na" : ""}"><div class="k-top"><span class="k-label">Costo estimado</span><span class="k-icon orange"><i class="bi bi-cash-stack"></i></span></div><div class="k-value money">${t.costo_estimado === null ? "Dato no disponible" : F.money0(t.costo_estimado)}</div><div class="k-foot">${t.productos_con_precio} de ${t.productos} con precio</div></div>`,
    ].join(""));
    A.set("#aviso", data.aviso_precios ? `<div class="notice warn"><i class="bi bi-info-circle"></i><div>${A.esc(data.aviso_precios)}</div></div>` : "");
    const f = data.filas;
    fill("#fMomento", uniq(f.map((x) => x.momento)), "Todos los momentos");
    fill("#fCat", uniq(f.map((x) => x.categoria)), "Todas las categorías");
    fill("#fEstado", uniq(f.map((x) => x.estado)), "Todos los estados");
    table.setRows(f);
    applyFilters();
    if (A.evento) A.$("#printEvento").textContent = `${A.evento.nombre || ""} · ${F.date(A.evento.fecha)}`;
    if (!calcReady) { initCalc(data.calculadora, false); calcReady = true; }
    else { calcBase = data.calculadora; }
  });
})();
