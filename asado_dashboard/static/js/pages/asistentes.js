/* Página 02 — Asistentes */
(function () {
  "use strict";
  const A = window.Asado, F = A.fmt;
  const ESTADO_KEY = { confirmado: "confirmado", no_asiste: "no_asiste", pendiente: "pendiente" };
  let data = null;

  const table = new A.Table("#tabla", {
    pageSize: 25,
    empty: "No hay invitados que coincidan con los filtros.",
    columns: [
      { key: "persona", label: "Apellido y nombre", render: (r) => A.person(r.persona) },
      { key: "area", label: "Área" },
      { key: "estado", label: "Estado", render: (r) => A.tag(ESTADO_KEY[r.estado_clave] || "otro", r.estado) },
      { key: "acompanantes", label: "Acomp.", num: true, render: (r) => (r.acompanantes === null ? A.dash(null) : F.int(r.acompanantes)) },
      { key: "personas", label: "Personas", num: true, render: (r) => (r.personas === null ? A.dash(null) : `<b>${F.int(r.personas)}</b>`) },
      { key: "preferencia_comida", label: "Preferencia" },
      { key: "fecha_respuesta", label: "Respuesta", text: (r) => F.date(r.fecha_respuesta), render: (r) => (r.fecha_respuesta ? F.date(r.fecha_respuesta) : A.dash(null)) },
      { key: "situacion", label: "Situación", render: (r) => A.tag(r.situacion === "Respondió" ? "confirmado" : r.situacion === "Sin respuesta" ? "pendiente" : "media", r.situacion) },
      { key: "comentarios", label: "Comentarios", sort: false, render: (r) => (r.comentarios ? `<small>${A.esc(r.comentarios)}</small>` : A.dash(null)) },
    ],
    footer: (rows) => `<tr><td colspan="3">Total filtrado: ${rows.length} invitado(s)</td><td class="num">${F.int(rows.reduce((s, r) => s + (r.acompanantes || 0), 0))}</td><td class="num">${F.int(rows.reduce((s, r) => s + (r.personas || 0), 0))}</td><td colspan="4"></td></tr>`,
  });

  function fill(sel, values, label) {
    const el = A.$(sel), cur = el.value;
    el.innerHTML = `<option value="">${label}</option>` + values.map((v) => `<option ${v === cur ? "selected" : ""}>${A.esc(v)}</option>`).join("");
  }

  function applyFilters() {
    const area = A.$("#fArea").value, est = A.$("#fEstado").value, pref = A.$("#fPref").value, sit = A.$("#fSit").value;
    table.setFilter((r) => (!area || r.area === area) && (!est || r.estado === est) && (!pref || r.preferencia_comida === pref) && (!sit || r.situacion === sit));
  }

  ["#fArea", "#fEstado", "#fPref", "#fSit"].forEach((s) => A.$(s).addEventListener("change", applyFilters));
  A.$("#q").addEventListener("input", (e) => table.search(e.target.value));
  A.$("#clearBtn").addEventListener("click", () => {
    ["#fArea", "#fEstado", "#fPref", "#fSit", "#q"].forEach((s) => (A.$(s).value = ""));
    table.search(""); applyFilters();
  });
  A.$("#printBtn").addEventListener("click", () => window.print());
  const exp = A.$("#exportBtn");
  if (exp) exp.addEventListener("click", () => A.csv("asistentes", [
    { label: "Apellido", key: "apellido" }, { label: "Nombre", key: "nombre" }, { label: "Área", key: "area" },
    { label: "Estado", key: "estado" }, { label: "Acompañantes", key: "acompanantes" }, { label: "Personas", key: "personas" },
    { label: "Preferencia de comida", key: "preferencia_comida" }, { label: "Fecha de respuesta", value: (r) => (r.fecha_respuesta ? F.date(r.fecha_respuesta) : "") },
    { label: "Situación", key: "situacion" }, { label: "Comentarios", key: "comentarios" },
  ], table.filtered, "asistentes"));

  function kpi(label, value, icon, tone = "") {
    return `<div class="kpi"><div class="k-top"><span class="k-label">${label}</span><span class="k-icon ${tone}"><i class="bi ${icon}"></i></span></div><div class="k-value">${value}</div></div>`;
  }

  A.page(async ({ fresh }) => {
    data = await A.api("asistentes", { fresh });
    const f = data.filas;
    const count = (k) => f.filter((r) => r.estado_clave === k).length;
    A.set("#aviso", data.aviso ? `<div class="notice warn"><i class="bi bi-info-circle"></i><div>${A.esc(data.aviso)}</div></div>` : "");
    A.$("#fuente").textContent = `Fuente: ${data.fuente} · ${f.length} registro(s)`;
    A.set("#kpis", [
      kpi("Invitados listados", F.int(f.length), "bi-people"),
      kpi("Confirmados", F.int(count("confirmado")), "bi-person-check-fill"),
      kpi("Personas (con acomp.)", F.int(f.reduce((s, r) => s + (r.personas || 0), 0)), "bi-people-fill", "orange"),
      data.completo ? kpi("Pendientes", F.int(count("pendiente")), "bi-hourglass-split", "gold") : "",
      data.completo ? kpi("No asisten", F.int(count("no_asiste")), "bi-person-x", "alert") : "",
      kpi("Inconsistencias", F.int(data.inconsistencias.length), "bi-bug", data.inconsistencias.length ? "alert" : ""),
    ].join(""));
    fill("#fArea", data.opciones.areas, "Todas las áreas");
    fill("#fEstado", data.opciones.estados, "Todos los estados");
    fill("#fPref", data.opciones.preferencias, "Todas las preferencias");
    fill("#fSit", [...new Set(f.map((r) => r.situacion))].sort(), "Toda situación");
    table.setRows(f);
    applyFilters();

    const inc = data.inconsistencias;
    const sev = { alta: "Alta", media: "Media", baja: "Baja" };
    A.set("#inconsistencias", inc.length
      ? `<div class="table-wrap"><table class="dt"><thead><tr><th><span class="th-static">Persona</span></th><th><span class="th-static">Tipo</span></th><th><span class="th-static">Detalle</span></th><th><span class="th-static">Severidad</span></th></tr></thead><tbody>
        ${inc.map((i) => `<tr><td>${A.esc(i.persona)}</td><td><b>${A.esc(i.tipo)}</b></td><td class="text-2">${A.esc(i.detalle)}</td><td>${A.tag(i.severidad, sev[i.severidad] || i.severidad)}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="na-box"><i class="bi bi-check2-circle"></i><b>Sin inconsistencias</b><small>${data.completo ? "Los datos de asistencia son coherentes." : "Con la vista completa (vw_Asistencia) se podrán validar fechas y estados."}</small></div>`);
  });
})();
