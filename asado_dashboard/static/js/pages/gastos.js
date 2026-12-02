/* Página 06 — Gastos y división de dinero */
(function () {
  "use strict";
  const A = window.Asado, F = A.fmt;
  const fin = A.can("ver_finanzas");
  let meta = null, gastosData = null, divData = null, formsReady = false;

  const kpi = (label, value, icon, tone = "", foot = "", money = true) =>
    `<div class="kpi${value === null ? " na" : ""}"><div class="k-top"><span class="k-label">${label}</span><span class="k-icon ${tone}"><i class="bi ${icon}"></i></span></div><div class="k-value${money ? " money" : ""}">${value === null ? "Dato no disponible" : value}</div><div class="k-foot">${foot}</div></div>`;

  /* ---------------- Tablas (solo perfiles con finanzas) ---------------- */
  const PAGO_LABEL = { pagado: "Pagó", parcial: "Pago parcial", no_pago: "No pagó", sin_cuota: "Sin cuota" };
  const tDiv = fin ? new A.Table("#tablaDiv", {
    pageSize: 25,
    columns: [
      { key: "persona", label: "Participante", render: (r) => A.person(r.persona, r.area) },
      { key: "cuota", label: "Cuota", num: true, render: (r) => F.money(r.cuota) },
      { key: "pagado_cuota", label: "Pagado cuota", num: true, render: (r) => F.money(r.pagado_cuota) },
      { key: "adelanto_compras", label: "Adelantó compras", num: true, render: (r) => (r.adelanto_compras ? `<span class="tag tag-info"><i class="bi bi-bag"></i>${F.money(r.adelanto_compras)}</span>` : A.dash(null)) },
      { key: "reintegrado", label: "Reintegrado", num: true, render: (r) => (r.reintegrado ? F.money(r.reintegrado) : A.dash(null)) },
      { key: "saldo", label: "Saldo", num: true, render: (r) => `<b class="${r.saldo < -1 ? "text-danger" : r.saldo > 1 ? "text-success" : ""}">${F.money(r.saldo)}</b>` },
      { key: "estado_pago", label: "Estado", render: (r) => A.tag(r.estado_clave, r.estado_pago) + (r.reintegro_pendiente > 0 ? ` <span class="tag tag-info"><i class="bi bi-arrow-return-left"></i>Reintegrar ${F.money0(r.reintegro_pendiente)}</span>` : "") },
    ],
    footer: (rows) => {
      const s = (k) => rows.reduce((t, r) => t + (Number(r[k]) || 0), 0);
      return `<tr><td>${rows.length} participante(s)</td><td class="num">${F.money(s("cuota"))}</td><td class="num">${F.money(s("pagado_cuota"))}</td><td class="num">${F.money(s("adelanto_compras"))}</td><td class="num">${F.money(s("reintegrado"))}</td><td class="num">${F.money(s("saldo"))}</td><td></td></tr>`;
    },
  }) : null;

  const tGastos = fin ? new A.Table("#tablaGastos", {
    pageSize: 10,
    columns: [
      { key: "fecha", label: "Fecha", text: (r) => F.date(r.fecha), render: (r) => F.date(r.fecha) },
      { key: "categoria", label: "Categoría" },
      { key: "concepto", label: "Concepto", render: (r) => `<b>${A.esc(r.concepto || "")}</b>${r.proveedor ? `<div class="text-3 small">${A.esc(r.proveedor)}</div>` : ""}` },
      { key: "importe", label: "Importe", num: true, render: (r) => F.money(r.importe) },
      { key: "pagado_por", label: "Pagado por", render: (r) => (r.pagado_por ? `<span class="tag tag-info"><i class="bi bi-person"></i>Adelanto: ${A.esc(r.pagado_por)}</span>` : `<span class="tag tag-muted"><i class="bi bi-safe"></i>Caja común</span>`) },
      { key: "medio_pago", label: "Medio" },
      { key: "comprobante", label: "Comprobante" },
    ],
    footer: (rows) => `<tr><td colspan="3">${rows.length} gasto(s)</td><td class="num">${F.money(rows.reduce((t, r) => t + Number(r.importe || 0), 0))}</td><td colspan="3"></td></tr>`,
  }) : null;

  if (fin) {
    A.$("#qDiv").addEventListener("input", (e) => tDiv.search(e.target.value));
    A.$("#fPago").addEventListener("change", (e) => {
      const v = e.target.value;
      tDiv.setFilter((r) => !v || (v === "reintegro" ? r.reintegro_pendiente > 0 : v === "adelanto" ? r.adelanto_compras > 0 : r.estado_clave === v));
    });
    A.$("#qG").addEventListener("input", (e) => tGastos.search(e.target.value));
    A.$("#fCatG").addEventListener("change", (e) => { const v = e.target.value; tGastos.setFilter((r) => !v || r.categoria === v); });
    const ed = A.$("#exportDiv");
    if (ed) ed.addEventListener("click", () => A.csv("division_dinero", [
      { label: "Participante", key: "persona" }, { label: "Área", key: "area" }, { label: "Cuota", key: "cuota" },
      { label: "Pagado cuota", key: "pagado_cuota" }, { label: "Adelanto compras", key: "adelanto_compras" }, { label: "Reintegrado", key: "reintegrado" },
      { label: "Saldo", key: "saldo" }, { label: "Deuda", key: "deuda" }, { label: "Reintegro pendiente", key: "reintegro_pendiente" }, { label: "Estado", key: "estado_pago" },
    ], tDiv.filtered, "division"));
    const eg = A.$("#exportGastos");
    if (eg) eg.addEventListener("click", () => A.csv("gastos", [
      { label: "Fecha", value: (r) => F.date(r.fecha) }, { label: "Categoría", key: "categoria" }, { label: "Concepto", key: "concepto" },
      { label: "Proveedor", key: "proveedor" }, { label: "Importe", key: "importe" }, { label: "Pagado por", key: "pagado_por" },
      { label: "Medio de pago", key: "medio_pago" }, { label: "Comprobante", key: "comprobante" },
    ], tGastos.filtered, "gastos"));
  }

  A.$("#catToggle").addEventListener("click", (e) => {
    const t = A.$("#catTable"), c = A.$("#catBox"); const show = t.hidden;
    t.hidden = !show; c.hidden = show; e.currentTarget.setAttribute("aria-pressed", String(show));
    e.currentTarget.innerHTML = show ? '<i class="bi bi-bar-chart"></i> Ver gráfico' : '<i class="bi bi-table"></i> Ver tabla';
  });

  function renderCategorias(g) {
    if (!g.disponible) {
      A.set("#catBox", A.na("Gastos reales: dato no disponible", g.motivo));
      A.$("#catToggle").hidden = true;
      return;
    }
    const cats = g.por_categoria;
    const total = g.total || 0;
    A.chart("catChart", () => ({
      type: "bar",
      data: { labels: cats.map((c) => c.categoria), datasets: [{ label: "Importe", data: cats.map((c) => c.importe), backgroundColor: A.cssVar("--s3"), borderRadius: 4, borderSkipped: "start", maxBarThickness: 22 }] },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${F.money(c.raw)} · ${F.pct(total ? (c.raw * 100) / total : null)} del total` } } },
        scales: { x: { beginAtZero: true, ticks: { callback: (v) => F.money0(v) }, grid: { color: A.cssVar("--grid") }, border: { display: false } }, y: { grid: { display: false }, border: { display: false } } },
      },
    }));
    A.set("#catTable", `<div class="table-wrap"><table class="dt"><thead><tr><th><span class="th-static">Categoría</span></th><th class="num"><span class="th-static">Importe</span></th><th class="num"><span class="th-static">%</span></th></tr></thead><tbody>
      ${cats.map((c) => `<tr><td>${A.esc(c.categoria)}</td><td class="num">${F.money(c.importe)}</td><td class="num">${F.pct(total ? (c.importe * 100) / total : null)}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${F.money(total)}</td><td class="num">100 %</td></tr></tfoot></table></div>`);
  }

  function renderRecaudacion(t) {
    if (!t) {
      A.set("#recaudacion", fin ? A.na("División por persona: dato no disponible", divData && divData.motivo) : A.na("Detalle restringido", "La recaudación individual solo la ven los perfiles autorizados."));
      return;
    }
    const row = (l, v, cls = "") => `<div class="d-flex justify-content-between py-1 border-bottom ${cls}"><span class="text-2">${l}</span><b class="tabular">${v}</b></div>`;
    A.set("#recaudacion", `
      <div class="d-flex justify-content-between align-items-end mb-1"><span class="text-2">Recaudación de cuotas</span><span class="display fs-3">${F.pct(t.pct_recaudacion)}</span></div>
      ${A.bar(t.pct_recaudacion)}
      <div class="d-flex gap-2 flex-wrap my-3">${A.tag("pagado", `${t.pagaron} pagaron`)}${A.tag("parcial", `${t.parcial} parcial`)}${A.tag("no_pago", `${t.no_pagaron} no pagaron`)}${A.tag("en_curso", `${t.con_adelantos} adelantaron`)}</div>
      ${row("Total recaudado (cuotas)", F.money(t.recaudado))}
      ${row("Adelantos para compras", F.money(t.adelantos))}
      ${row("Reintegros ya entregados", F.money(t.reintegrados))}
      ${row("Deuda pendiente", F.money(t.deuda_pendiente), t.deuda_pendiente ? "text-danger" : "")}
      ${row("Reintegros pendientes", F.money(t.reintegros_pendientes))}
      ${row("Saldo general de caja", t.saldo_caja === null ? "Dato no disponible" : F.money(t.saldo_caja))}
      <small class="text-3 d-block mt-2">Cuota ${divData.cuota_origen === "calculada" ? "calculada: gastos ÷ aportantes" : "informada por la base"}.</small>`);
  }

  /* ---------------- Formularios (escritura) ---------------- */
  function setupForms() {
    if (formsReady || !A.can("escribir")) return;
    formsReady = true;
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
    A.$("#gFecha").value = today; A.$("#pFecha").value = today;
    A.$("#gCat").innerHTML = (gastosData.categorias || []).map((c) => `<option>${A.esc(c)}</option>`).join("");
    A.$("#pTipo").innerHTML = Object.entries(gastosData.tipos_pago || {}).map(([k, v]) => `<option value="${A.esc(k)}">${A.esc(v)}</option>`).join("");
    const bind = (formId, errId, path, modalId) => {
      A.$(formId).addEventListener("submit", async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.target).entries());
        const btn = e.target.querySelector("[type=submit]"); btn.disabled = true;
        A.$(errId).textContent = "";
        try {
          await A.api(path, { method: "POST", body });
          window.bootstrap.Modal.getOrCreateInstance(A.$(modalId)).hide();
          e.target.reset(); A.$("#gFecha").value = today; A.$("#pFecha").value = today;
          A.toast("Registro guardado.");
          A.reload(true);
        } catch (err) {
          const campos = err.extra && err.extra.campos ? Object.values(err.extra.campos).join(" ") : "";
          A.$(errId).textContent = `${err.message} ${campos}`;
        } finally { btn.disabled = false; }
      });
    };
    bind("#formGasto", "#gErr", "gastos", "#modalGasto");
    bind("#formPago", "#pErr", "pagos", "#modalPago");
  }

  function renderWriteState() {
    if (!A.can("escribir") || !meta) return;
    const g = meta.escritura.gasto, p = meta.escritura.pago;
    const bg = A.$("#btnGasto"), bp = A.$("#btnPago");
    [[bg, g, meta.escritura_motivo.gasto], [bp, p, meta.escritura_motivo.pago]].forEach(([b, okW, motivo]) => {
      if (!b) return;
      b.disabled = !okW;
      b.title = okW ? "" : motivo || "Escritura deshabilitada";
    });
    A.set("#writeNotice", !g || !p
      ? `<div class="notice"><i class="bi bi-lock"></i><div><b>Registro de gastos y pagos deshabilitado.</b> ${A.esc(meta.escritura_motivo.gasto || meta.escritura_motivo.pago || "")}</div></div>`
      : meta.demo ? `<div class="notice warn"><i class="bi bi-cone-striped"></i><div>Modo demostración con escritura habilitada: los registros se guardan solo en memoria y se pierden al reiniciar.</div></div>` : "");
  }

  A.page(async ({ fresh }) => {
    const tasks = [A.api("gastos", { fresh }), fin ? A.api("division", { fresh }) : Promise.resolve(null), meta ? Promise.resolve(meta) : A.api("meta")];
    const [g, div, m] = await Promise.all(tasks);
    gastosData = g; divData = div; meta = m;
    const t = div && div.disponible ? div.totales : null;
    const dif = g.presupuesto !== null && g.total !== null ? g.presupuesto - g.total : null;
    A.set("#aviso", [
      !g.disponible ? `<div class="notice warn"><i class="bi bi-database-x"></i><div><b>Gastos reales: dato no disponible.</b> ${A.esc(g.motivo || "")}</div></div>` : "",
      div && !div.disponible ? `<div class="notice warn"><i class="bi bi-database-x"></i><div><b>División por persona: dato no disponible.</b> ${A.esc(div.motivo || "")}</div></div>` : "",
      div && div.disponible && div.avisos.length ? `<div class="notice warn"><i class="bi bi-exclamation-triangle"></i><div><b>Revisar conciliación</b><ul class="mb-0 ps-3">${div.avisos.map((a) => `<li>${A.esc(a)}</li>`).join("")}</ul></div></div>` : "",
    ].join(""));
    A.set("#kpis", [
      kpi("Presupuesto inicial", g.presupuesto === null ? null : F.money0(g.presupuesto), "bi-calculator", "orange", "Estimado por consumo"),
      kpi("Gastos reales", g.total === null ? null : F.money0(g.total), "bi-receipt", "", g.disponible ? `${g.cantidad} gasto(s)` : ""),
      kpi("Diferencia", dif === null ? null : F.money0(dif), dif !== null && dif < 0 ? "bi-graph-up-arrow" : "bi-graph-down-arrow", dif !== null && dif < 0 ? "alert" : "", dif === null ? "" : dif >= 0 ? "Por debajo del presupuesto" : "Excede el presupuesto"),
      fin ? kpi("Cuota individual", t ? F.money(t.cuota) : null, "bi-person-badge", "gold", t ? `${t.aportantes} aportantes` : "") : "",
      fin ? kpi("Total recaudado", t ? F.money0(t.recaudado) : null, "bi-piggy-bank", "", t ? F.pct(t.pct_recaudacion) + " de las cuotas" : "") : "",
      fin ? kpi("Deuda pendiente", t ? F.money0(t.deuda_pendiente) : null, "bi-exclamation-circle", t && t.deuda_pendiente ? "alert" : "") : "",
      fin ? kpi("Reintegros pendientes", t ? F.money0(t.reintegros_pendientes) : null, "bi-arrow-return-left", "gold") : "",
      fin ? kpi("Saldo general", t && t.saldo_caja !== null ? F.money0(t.saldo_caja) : null, "bi-safe", "", "Caja común") : "",
    ].join(""));
    renderCategorias(g);
    renderRecaudacion(t);
    if (fin) {
      if (div && !div.disponible) tDiv.empty = "Dato no disponible: " + (div.motivo || "");
      tDiv.setRows(div && div.disponible ? div.filas : []);
      if (!g.disponible) tGastos.empty = "Dato no disponible: " + (g.motivo || "");
      tGastos.setRows(g.filas || []);
      const cats = [...new Set((g.filas || []).map((r) => r.categoria).filter(Boolean))].sort();
      const sel = A.$("#fCatG"), cur = sel.value;
      sel.innerHTML = `<option value="">Todas las categorías</option>` + cats.map((c) => `<option ${c === cur ? "selected" : ""}>${A.esc(c)}</option>`).join("");
      const dl = A.$("#personasList");
      if (dl && div && div.disponible) dl.innerHTML = div.filas.map((r) => `<option value="${A.esc(r.persona)}"></option>`).join("");
    }
    renderWriteState();
    setupForms();
  });
})();
