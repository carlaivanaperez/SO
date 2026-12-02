/* Página 07 — Post asado y cierre */
(function () {
  "use strict";
  const A = window.Asado, F = A.fmt;
  let data = null;
  const m = (v) => (v === null || v === undefined ? null : F.money(v));
  const kpi = (label, value, icon, tone = "", foot = "") =>
    `<div class="kpi${value === null ? " na" : ""}"><div class="k-top"><span class="k-label">${label}</span><span class="k-icon ${tone}"><i class="bi ${icon}"></i></span></div><div class="k-value money">${value === null ? "Dato no disponible" : value}</div><div class="k-foot">${foot}</div></div>`;

  A.$("#printBtn").addEventListener("click", () => window.print());
  const exp = A.$("#exportBtn");
  if (exp) exp.addEventListener("click", () => {
    if (!data) return;
    const d = data, rows = [];
    const add = (sec, concepto, valor) => rows.push({ sec, concepto, valor: valor === null || valor === undefined ? "Dato no disponible" : valor });
    add("Estado", "Estado del cierre", d.estado);
    add("Asistencia", "Confirmados", d.asistencia.confirmados);
    add("Asistencia", "Personas (con acompañantes)", d.asistencia.personas);
    add("Asistencia", "Asistencia efectiva", d.asistencia.efectiva);
    add("Economía", "Presupuesto estimado", d.presupuesto);
    add("Economía", "Gastos definitivos", d.gastos_definitivos);
    (d.por_categoria || []).forEach((c) => add("Gastos por categoría", c.categoria, c.importe));
    add("Economía", "Personas que aportan", d.aportantes);
    add("Economía", "Cuota definitiva", d.cuota);
    add("Economía", "Recaudado (cuotas)", d.recaudado);
    add("Economía", "Adelantos para compras", d.adelantos);
    add("Economía", "Reintegros entregados", d.reintegrados);
    add("Economía", "Deuda pendiente", d.deuda_pendiente);
    add("Economía", "Reintegros pendientes", d.reintegros_pendientes);
    add("Economía", "Saldo de caja", d.saldo_caja);
    add("Economía", "Balance final", d.balance);
    d.deudores.forEach((p) => add("Deudores", p.persona, p.deuda));
    d.a_reintegrar.forEach((p) => add("Reintegros pendientes", p.persona, p.reintegro_pendiente));
    d.observaciones.forEach((o) => add("Observaciones", o, ""));
    d.faltantes.forEach((f) => add("Información faltante", f.dato, f.como));
    A.csv("cierre_evento", [{ label: "Sección", key: "sec" }, { label: "Concepto", key: "concepto" }, { label: "Valor", key: "valor" }], rows, "cierre");
  });

  function personList(list, key, empty) {
    return list.length
      ? `<div class="table-wrap"><table class="dt"><thead><tr><th><span class="th-static">Persona</span></th><th class="num"><span class="th-static">Importe</span></th></tr></thead><tbody>${list.map((p) => `<tr><td>${A.person(p.persona, p.area)}</td><td class="num"><b>${F.money(p[key])}</b></td></tr>`).join("")}</tbody>
        <tfoot><tr><td>Total</td><td class="num">${F.money(list.reduce((s, p) => s + p[key], 0))}</td></tr></tfoot></table></div>`
      : `<div class="na-box"><i class="bi bi-check2-circle"></i><b>${empty}</b></div>`;
  }

  A.page(async ({ fresh }) => {
    const d = (data = await A.api("cierre", { fresh }));
    const tagKey = d.estado === "Cerrado" ? "confirmado" : d.estado === "Abierto" ? "pendiente" : "otro";
    A.set("#estado", `<div class="notice ${d.estado === "Cerrado" ? "" : "warn"}"><i class="bi ${d.estado === "Cerrado" ? "bi-patch-check" : "bi-hourglass-split"}"></i><div><b>Estado del cierre:</b> ${A.tag(tagKey, d.estado)} ${d.estado === "Abierto" ? "Quedan deudas o reintegros por saldar." : d.estado === "Cerrado" ? "Cuentas saldadas." : "Falta información para calcular el balance."}</div></div>`);
    if (A.evento) { A.$("#printTitle").textContent = `Cierre — ${A.evento.nombre || "Evento"}`; }
    A.$("#printDate").textContent = `Generado el ${F.datetime(new Date())}`;
    A.set("#kpis", [
      kpi("Gastos definitivos", m(d.gastos_definitivos), "bi-receipt", "orange"),
      kpi("Personas que aportan", d.aportantes === null || d.aportantes === undefined ? null : F.int(d.aportantes), "bi-people"),
      kpi("Cuota definitiva", m(d.cuota), "bi-person-badge", "gold"),
      kpi("Recaudación", m(d.recaudado), "bi-piggy-bank"),
      kpi("Deuda pendiente", m(d.deuda_pendiente), "bi-exclamation-circle", d.deuda_pendiente ? "alert" : ""),
      kpi("Reintegros pendientes", m(d.reintegros_pendientes), "bi-arrow-return-left", "gold"),
      kpi("Balance final", m(d.balance), "bi-scale", d.balance && Math.abs(d.balance) > 1 ? "alert" : ""),
    ].join(""));
    const a = d.asistencia;
    A.set("#asistencia", `<div class="row g-2 text-center">
        <div class="col-4"><div class="display fs-2">${F.int(a.confirmados)}</div><small class="text-3">confirmados</small></div>
        <div class="col-4"><div class="display fs-2">${F.int(a.personas)}</div><small class="text-3">personas</small></div>
        <div class="col-4"><div class="display fs-2">${a.efectiva === null ? "—" : F.int(a.efectiva)}</div><small class="text-3">asistieron</small></div></div>
      ${a.efectiva === null ? `<div class="mt-3">${A.na("Asistencia efectiva: dato no disponible", "Se necesita registrar quién asistió (columna 'asistio' en vw_Asistencia).")}</div>` : `<div class="mt-3"><small class="text-3">Asistencia efectiva sobre confirmados: ${F.pct(a.pct)}</small>${A.bar(a.pct)}</div>`}`);
    const row = (l, v, strong) => `<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-2">${l}</span>${strong ? "<b>" : "<span>"}${v === null || v === undefined ? "Dato no disponible" : F.money(v)}${strong ? "</b>" : "</span>"}</div>`;
    A.set("#balance", [
      row("Presupuesto estimado", d.presupuesto), row("Gastos definitivos", d.gastos_definitivos, true),
      row("Recaudado por cuotas", d.recaudado), row("Adelantos para compras", d.adelantos), row("Reintegros entregados", d.reintegrados),
      row("Saldo de caja", d.saldo_caja, true), row("+ Deuda pendiente", d.deuda_pendiente), row("− Reintegros pendientes", d.reintegros_pendientes),
      row("= Balance final (debería ser $ 0)", d.balance, true),
    ].join(""));
    A.set("#deudores", personList(d.deudores, "deuda", "Nadie debe dinero"));
    A.set("#reintegros", personList(d.a_reintegrar, "reintegro_pendiente", "No hay reintegros pendientes"));
    A.set("#observaciones", d.observaciones.length ? `<ul class="mb-0 ps-3">${d.observaciones.map((o) => `<li class="mb-1">${A.esc(o)}</li>`).join("")}</ul>` : `<p class="text-3 mb-0">Sin observaciones.</p>`);
    A.set("#faltantes", d.faltantes.length ? `<div class="alert-list">${d.faltantes.map((f) => `<div class="alert-item media"><i class="bi bi-database-x"></i><div><b>${A.esc(f.dato)}</b><small>${A.esc(f.como)}</small></div></div>`).join("")}</div>` : `<p class="text-3 mb-0">No falta información.</p>`);
  });
})();
