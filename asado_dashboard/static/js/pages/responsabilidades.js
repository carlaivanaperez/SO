/* Página 03 — Responsabilidades y tareas */
(function () {
  "use strict";
  const A = window.Asado, F = A.fmt;
  let data = null;
  const COB_LABEL = { sin_cubrir: "Sin cubrir", parcial: "Parcial", cubierta: "Cubierta" };

  /* Pestañas */
  A.$$("[data-tab]").forEach((b) => b.addEventListener("click", () => {
    A.$$("[data-tab]").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-selected", String(x === b)); });
    A.$$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
  }));

  const tTareas = new A.Table("#tablaTareas", {
    pageSize: 25,
    columns: [
      { key: "tarea", label: "Tarea", render: (r) => `<b>${A.esc(r.tarea)}</b>` },
      { key: "cupo", label: "Cupo", num: true },
      { key: "asignados", label: "Asignados", num: true },
      { key: "faltan", label: "Faltan", num: true, render: (r) => (r.faltan > 0 ? `<b class="text-danger">${r.faltan}</b>` : "0") },
      { key: "pct", label: "Cobertura", sortValue: (r) => r.pct, render: (r) => `<div class="d-flex align-items-center gap-2"><div class="flex-grow-1">${A.bar(r.pct, r.cobertura === "sin_cubrir" ? "crit" : r.cobertura === "parcial" ? "ember" : "")}</div><small class="tabular">${F.pct(r.pct)}</small></div>` },
      { key: "responsables", label: "Responsables" },
      { key: "estado", label: "Estado", render: (r) => A.tag(r.cobertura, r.estado || COB_LABEL[r.cobertura]) },
    ],
  });
  A.$("#qT").addEventListener("input", (e) => tTareas.search(e.target.value));
  A.$("#fCob").addEventListener("change", (e) => { const v = e.target.value; tTareas.setFilter((r) => !v || r.cobertura === v); });

  function renderPersonas() {
    const q = A.norm(A.$("#qP").value);
    const list = data.por_persona.filter((p) => !q || A.norm(p.persona).includes(q) || A.norm(p.area).includes(q));
    A.set("#personas", list.length
      ? list.map((p) => `<div class="person-card">${A.person(p.persona, p.area)}<ul>${p.items.map((i) => `<li><i class="bi bi-check2-circle" aria-hidden="true"></i><span><b>${A.esc(i.que)}</b>${i.cantidad !== null && i.cantidad !== undefined ? ` · ${F.qty(i.cantidad, i.unidad)}` : ""}<br><small class="text-3">${A.esc([i.tipo, i.rol].filter(Boolean).join(" · "))}</small></span></li>`).join("")}</ul></div>`).join("")
      : A.na("Sin resultados", q ? "Ninguna persona coincide con la búsqueda." : "vw_Responsabilidades no devolvió filas."));
  }
  A.$("#qP").addEventListener("input", renderPersonas);

  function renderKanban(k) {
    const cols = [["pendiente", "Pendiente", "bi-circle", "sin cubrir"], ["en_curso", "En curso", "bi-arrow-repeat", "cupos parciales"], ["completada", "Lista", "bi-check-circle-fill", "cupos cubiertos"]];
    A.$("#kanbanCriterio").textContent = k.criterio;
    A.set("#kanban", cols.map(([key, label, ico, hint]) => {
      const items = k.columnas[key] || [];
      return `<div class="kanban-col ${key}"><h3><i class="bi ${ico}" aria-hidden="true"></i>${label} <small class="text-3 text-lowercase fw-normal">(${hint})</small><span class="count">${items.length}</span></h3>
        ${items.map((t) => `<div class="k-card"><b>${A.esc(t.tarea)}</b><small><i class="bi bi-people"></i> ${t.asignados}/${t.cupo} · ${t.responsables ? A.esc(t.responsables) : "<em>sin responsables</em>"}</small>${A.bar(t.pct, key === "pendiente" ? "crit" : key === "en_curso" ? "ember" : "")}</div>`).join("") || `<small class="text-3 d-block p-2">Sin tareas en esta columna.</small>`}
      </div>`;
    }).join(""));
  }

  A.page(async ({ fresh }) => {
    data = await A.api("responsabilidades", { fresh });
    const t = data.totales;
    const kpi = (label, value, icon, tone = "", foot = "") => `<div class="kpi"><div class="k-top"><span class="k-label">${label}</span><span class="k-icon ${tone}"><i class="bi ${icon}"></i></span></div><div class="k-value">${value}</div><div class="k-foot">${foot}</div></div>`;
    A.set("#kpis", [
      kpi("Tareas", F.int(t.tareas), "bi-list-task", "", `${F.int(t.cubiertas)} cubiertas`),
      kpi("Cupos necesarios", F.int(t.cupos), "bi-grid-3x3-gap", "orange"),
      kpi("Personas asignadas", F.int(t.asignados), "bi-person-check", "", F.pct(t.cupos ? (t.asignados * 100) / t.cupos : null) + " de cobertura"),
      kpi("Cupos faltantes", F.int(t.faltan), "bi-person-dash", t.faltan ? "alert" : ""),
      kpi("Confirmados sin tareas", F.int(data.sin_tareas.length), "bi-person-plus", "gold"),
      kpi("Alertas de asignación", F.int(data.alertas.length), "bi-exclamation-triangle", data.alertas.length ? "alert" : ""),
    ].join(""));

    A.set("#alertasBox", data.alertas.length
      ? `<div class="notice crit"><i class="bi bi-exclamation-triangle-fill"></i><div><b>Tareas asignadas a personas que no confirmaron asistencia</b><ul class="mb-0 ps-3">${data.alertas.map((a) => `<li><b>${A.esc(a.tarea)}</b>: ${A.esc(a.persona)} — ${A.esc(a.situacion)}</li>`).join("")}</ul></div></div>`
      : "");

    renderKanban(data.kanban);
    tTareas.setRows(data.tareas);
    renderPersonas();

    A.set("#sinCubrir", data.sin_cubrir.length
      ? `<div class="alert-list">${data.sin_cubrir.map((s) => `<div class="alert-item ${s.asignados === 0 ? "critica" : "media"}"><i class="bi ${s.asignados === 0 ? "bi-exclamation-octagon-fill" : "bi-exclamation-circle"}"></i><div><b>${A.esc(s.tarea)}</b><small>Faltan ${s.faltan} de ${s.cupo}${s.responsables ? " · hoy: " + A.esc(s.responsables) : " · sin responsables"}</small></div></div>`).join("")}</div>`
      : `<div class="na-box"><i class="bi bi-check2-all"></i><b>Todas las tareas están cubiertas</b></div>`);

    A.set("#sinTareas", data.sin_tareas.length
      ? `<div class="people-grid">${data.sin_tareas.map((p) => `<div class="person-card">${A.person(p.persona, p.area)}</div>`).join("")}</div>`
      : `<div class="na-box"><i class="bi bi-emoji-sunglasses"></i><b>Todos los confirmados tienen alguna tarea</b></div>`);
  });
})();
