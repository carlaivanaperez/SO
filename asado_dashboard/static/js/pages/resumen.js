/* Página 01 — Resumen general */
(function () {
  "use strict";
  const A = window.Asado, F = A.fmt;
  let last = null;

  function kpi(label, value, icon, foot, opts = {}) {
    const na = value === null || value === undefined;
    const tone = opts.tone ? ` ${opts.tone}` : "";
    return `<div class="kpi${na ? " na" : ""}">
      <div class="k-top"><span class="k-label">${A.esc(label)}</span><span class="k-icon${tone}"><i class="bi ${icon}" aria-hidden="true"></i></span></div>
      <div class="k-value${opts.money ? " money" : ""}">${na ? "Dato no disponible" : value}</div>
      <div class="k-foot">${foot || ""}</div>
      ${opts.bar !== undefined && opts.bar !== null ? `<div class="bar" data-w="${opts.bar}"></div>` : ""}
    </div>`;
  }

  function renderHero(d) {
    const ev = d.evento || {};
    const wd = F.weekday(ev.fecha);
    A.set("#heroMeta", [
      ev.fecha ? `<span><i class="bi bi-calendar-heart"></i>${A.esc(wd ? wd[0].toUpperCase() + wd.slice(1) : "")} ${F.date(ev.fecha)}</span>` : "",
      ev.hora_inicio ? `<span><i class="bi bi-moon-stars"></i>Desde las ${A.esc(ev.hora_inicio)}${ev.cena ? ` · cena estimada ${A.esc(ev.cena)}` : ""}</span>` : "",
      ev.lugar ? `<span><i class="bi bi-geo-alt-fill"></i>${A.esc(ev.lugar)}${ev.direccion ? ` — ${A.esc(ev.direccion)}` : ""}</span>` : "",
    ].join(""));
    if (ev.nombre) A.$("#heroTitle").textContent = ev.nombre;
    const p = d.progreso;
    A.set("#heroProgress", `
      <div class="d-flex align-items-end justify-content-between gap-2">
        <div><div class="eyebrow">Organización</div><div class="big">${p.general === null ? "—" : Math.round(p.general) + "%"}</div></div>
        <i class="bi bi-fire fs-1 text-warning opacity-75" aria-hidden="true"></i>
      </div>
      ${A.bar(p.general, "ember")}
      ${p.componentes.map((c) => `<div class="row-p"><div class="d-flex justify-content-between"><span>${A.esc(c.nombre)}</span><b>${F.pct(c.pct)}</b></div>${A.bar(c.pct)}<small class="opacity-75">${A.esc(c.detalle)}</small></div>`).join("")}
    `);
  }

  function renderCountdown(p) {
    const box = A.$("#heroCountdown");
    if (!box) return;
    if (!p) { box.innerHTML = ""; return; }
    if (p.estado === "en_curso") { box.innerHTML = `<div class="cd-msg"><i class="bi bi-fire"></i> ¡El asado está en marcha! Buen provecho.</div>`; return; }
    if (p.estado === "fin") { box.innerHTML = `<div class="cd-msg"><i class="bi bi-stars"></i> Evento finalizado. ¡Gracias por participar!</div>`; return; }
    const pad = (n) => String(n).padStart(2, "0");
    box.innerHTML = `<div class="countdown" aria-label="Cuenta regresiva">
      <div class="cd-box"><b>${p.d}</b><span>${p.d === 1 ? "día" : "días"}</span></div>
      <div class="cd-box"><b>${pad(p.h)}</b><span>horas</span></div>
      <div class="cd-box"><b>${pad(p.m)}</b><span>min</span></div>
      <div class="cd-box"><b>${pad(p.s)}</b><span>seg</span></div></div>`;
  }
  document.addEventListener("asado:tick", (e) => renderCountdown(e.detail));

  function renderKpis(k) {
    A.set("#kpis", [
      kpi("Total de invitados", F.int(k.invitados), "bi-envelope-paper-heart", "Confirmados + pendientes + no asisten"),
      kpi("Confirmados", F.int(k.confirmados), "bi-person-check-fill", `${F.pct(k.pct_confirmacion)} del total`, { bar: k.pct_confirmacion }),
      kpi("Personas totales", F.int(k.personas), "bi-people-fill", "Incluye acompañantes", { tone: "orange" }),
      kpi("No asisten", F.int(k.no_asisten), "bi-person-x", "", { tone: "alert" }),
      kpi("Pendientes", F.int(k.pendientes), "bi-hourglass-split", "Sin respuesta todavía", { tone: "gold" }),
      kpi("Confirmación", F.pct(k.pct_confirmacion), "bi-percent", "Confirmados / invitados", { bar: k.pct_confirmacion }),
      kpi("Áreas participantes", F.int(k.areas), "bi-diagram-3", "Con al menos un confirmado"),
      kpi("Tareas cubiertas", F.int(k.tareas_cubiertas), "bi-check2-square", `de ${F.int(k.tareas_total)} tareas`, { bar: k.tareas_total ? (k.tareas_cubiertas * 100) / k.tareas_total : 0 }),
      kpi("Tareas pendientes", F.int(k.tareas_pendientes), "bi-clipboard-x", "Con cupos sin cubrir", { tone: k.tareas_pendientes ? "alert" : "" }),
      kpi("Compras pendientes", F.int(k.compras_pendientes), "bi-cart-x", `de ${F.int(k.compras_total)} productos`, { tone: "gold" }),
      kpi("Presupuesto estimado", k.presupuesto === null ? null : F.money0(k.presupuesto), "bi-calculator", "Según consumo planificado", { money: true, tone: "orange" }),
      kpi("Gastos reales", k.gasto_real === null ? null : F.money0(k.gasto_real), "bi-receipt", k.gasto_real === null ? "Requiere mapear vw_Gastos" : "Acumulado registrado", { money: true }),
      kpi("Costo por persona", k.costo_por_persona === null ? null : F.money0(k.costo_por_persona), "bi-person-badge", k.costo_por_persona_base ? `Base: ${k.costo_por_persona_base}` : "", { money: true, tone: "gold" }),
    ].join(""));
  }

  function renderAreas(areas) {
    const sorted = areas.slice().sort((a, b) => b.confirmados - a.confirmados);
    const box = A.$("#areasChartBox");
    box.classList.toggle("h-380", sorted.length <= 14);
    if (sorted.length > 14) box.style.height = sorted.length * 26 + 40 + "px";
    A.chart("areasChart", () => ({
      type: "bar",
      data: {
        labels: sorted.map((a) => a.area),
        datasets: [{
          label: "Confirmados", data: sorted.map((a) => a.confirmados),
          backgroundColor: A.cssVar("--s1"), borderRadius: 4, borderSkipped: "start", maxBarThickness: 18, categoryPercentage: 0.8,
        }],
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (c) => { const a = sorted[c.dataIndex]; return ` ${a.confirmados} confirmados · ${a.personas} personas`; } } },
        },
        scales: {
          x: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: A.cssVar("--grid") }, border: { display: false } },
          y: { grid: { display: false }, border: { display: false }, ticks: { color: A.cssVar("--text-2"), autoSkip: false } },
        },
      },
    }));
    A.set("#areasTable", `<div class="table-wrap"><table class="dt"><thead><tr><th><span class="th-static">Área</span></th><th class="num"><span class="th-static">Confirmados</span></th><th class="num"><span class="th-static">Personas</span></th></tr></thead>
      <tbody>${sorted.map((a) => `<tr><td>${A.esc(a.area)}</td><td class="num">${a.confirmados}</td><td class="num">${a.personas}</td></tr>`).join("") || `<tr><td class="empty" colspan="3">Sin datos</td></tr>`}</tbody></table></div>`);
  }

  function renderEstados(estados) {
    const color = { confirmado: A.cssVar("--ok"), pendiente: A.cssVar("--s5"), no_asiste: A.cssVar("--text-3") };
    const total = estados.reduce((s, e) => s + e.cantidad, 0);
    A.$("#donutTotal").textContent = F.int(total);
    A.chart("estadosChart", () => ({
      type: "doughnut",
      data: {
        labels: estados.map((e) => e.estado),
        datasets: [{ data: estados.map((e) => e.cantidad), backgroundColor: estados.map((e) => color[e.clave]), borderColor: A.cssVar("--surface"), borderWidth: 2, hoverOffset: 6 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: "70%",
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${c.raw} (${F.pct(total ? (c.raw * 100) / total : 0)})` } } },
      },
    }));
    A.set("#estadosLegend", estados.map((e) => `<span><i data-bg="${color[e.clave]}"></i>${A.esc(e.estado)} <b>${e.cantidad}</b> · ${F.pct(total ? (e.cantidad * 100) / total : null)}</span>`).join(""));
  }

  function renderAlertas(alertas) {
    const ico = { critica: "bi-exclamation-octagon-fill", alta: "bi-exclamation-triangle-fill", media: "bi-exclamation-circle" };
    A.set("#alertas", alertas.length
      ? alertas.slice(0, 7).map((a) => `<div class="alert-item ${a.nivel}"><i class="bi ${ico[a.nivel] || "bi-info-circle"}" aria-hidden="true"></i><div><b>${A.esc(a.titulo)}</b><small>${A.esc(a.detalle || "")}</small></div><span class="ms-auto">${A.tag(a.nivel, a.nivel === "critica" ? "Crítica" : a.nivel === "alta" ? "Alta" : "Media")}</span></div>`).join("") +
        (alertas.length > 7 ? `<small class="text-3">y ${alertas.length - 7} alerta(s) más.</small>` : "")
      : `<div class="na-box"><i class="bi bi-emoji-smile"></i><b>Sin alertas</b><small>Todo en orden por ahora.</small></div>`);
  }

  function renderProximas(tareas) {
    A.set("#proximas", tareas.length
      ? tareas.map((t) => `<div class="mb-3"><div class="d-flex justify-content-between gap-2"><b class="small">${A.esc(t.tarea)}</b>${A.tag(t.cobertura, t.cobertura === "sin_cubrir" ? "Sin cubrir" : "Parcial")}</div>
          ${A.bar(t.pct, t.cobertura === "sin_cubrir" ? "crit" : "ember")}<small class="text-3">${t.asignados}/${t.cupo} asignados · faltan ${t.faltan}${t.responsables ? " · " + A.esc(t.responsables) : ""}</small></div>`).join("")
      : `<div class="na-box"><i class="bi bi-check2-all"></i><b>Todas las tareas tienen responsables</b></div>`);
  }

  function renderEconomia(e) {
    const row = (label, val, cls = "") => `<div class="d-flex justify-content-between py-1 ${cls}"><span class="text-2">${label}</span><b class="tabular">${val}</b></div>`;
    let html = row("Presupuesto estimado", e.presupuesto === null ? "Dato no disponible" : F.money(e.presupuesto));
    if (e.gasto_real === null) {
      html += A.na("Gastos reales: dato no disponible", "Falta mapear la vista vw_Gastos (ver database/mappings.py).");
    } else {
      html += row("Gasto real", F.money(e.gasto_real));
      if (e.diferencia !== null) html += row(e.diferencia >= 0 ? "Disponible vs. presupuesto" : "Excedido", F.money(Math.abs(e.diferencia)), e.diferencia < 0 ? "text-danger" : "");
      if (e.pct_ejecutado !== null) html += `<div class="mt-1"><small class="text-3">Ejecución del presupuesto: ${F.pct(e.pct_ejecutado)}</small>${A.bar(e.pct_ejecutado, e.pct_ejecutado > 100 ? "crit" : "ember")}</div>`;
    }
    if (e.recaudado !== null && e.recaudado !== undefined) {
      html += `<hr class="my-2">` + row("Recaudado (cuotas)", F.money(e.recaudado));
      html += `<small class="text-3">Avance de recaudación: ${F.pct(e.pct_recaudacion)}</small>${A.bar(e.pct_recaudacion)}`;
    }
    A.set("#economia", html);
  }

  function renderResponsables(list) {
    A.set("#responsables", list.length
      ? list.slice(0, 12).map((p) => `<div class="person-card">${A.person(p.persona, `${p.cantidad} responsabilidad${p.cantidad === 1 ? "" : "es"}`)}<ul>${p.items.slice(0, 4).map((i) => `<li><i class="bi bi-dot"></i>${A.esc(i)}</li>`).join("")}${p.items.length > 4 ? `<li class="text-3">+${p.items.length - 4} más</li>` : ""}</ul></div>`).join("")
      : A.na("Sin responsabilidades registradas", "vw_Responsabilidades no devolvió filas."));
  }

  function renderFaltantes(f) {
    A.set("#faltantes", f.length ? `<div class="notice warn"><i class="bi bi-info-circle"></i><div><b>Información incompleta</b><ul class="mb-0 ps-3">${f.map((x) => `<li>${A.esc(x)}</li>`).join("")}</ul></div></div>` : "");
  }

  A.$("#areasToggle").addEventListener("click", (e) => {
    const t = A.$("#areasTable"), c = A.$("#areasChartBox");
    const showTable = t.hidden;
    t.hidden = !showTable; c.hidden = showTable;
    e.currentTarget.setAttribute("aria-pressed", String(showTable));
    e.currentTarget.innerHTML = showTable ? '<i class="bi bi-bar-chart"></i> Ver gráfico' : '<i class="bi bi-table"></i> Ver tabla';
  });

  A.page(async ({ fresh }) => {
    const d = await A.api("resumen", { fresh });
    last = d;
    renderHero(d);
    renderCountdown(A.countdownParts());
    renderFaltantes(d.faltantes);
    renderKpis(d.kpis);
    renderAreas(d.areas);
    renderEstados(d.estados);
    renderAlertas(d.alertas);
    renderProximas(d.proximas_tareas);
    renderEconomia(d.economia);
    renderResponsables(d.responsabilidades);
  });
})();
