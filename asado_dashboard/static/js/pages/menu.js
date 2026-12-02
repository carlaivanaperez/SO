/* Página 04 — Menú del asado */
(function () {
  "use strict";
  const A = window.Asado, F = A.fmt;
  const ESTADO = { comprado: "comprado", pendiente: "pendiente", en_curso: "en_curso", otro: "otro" };
  A.$("#printBtn").addEventListener("click", () => window.print());

  function dish(p) {
    const pp = p.por_persona ? `${F.num(p.por_persona.valor, 2)} ${A.esc(p.por_persona.unidad)} por persona` : "Por persona: dato no disponible";
    return `<article class="dish">
      <div class="cat">${A.esc(p.categoria || "")}${p.presentacion ? " · " + A.esc(p.presentacion) : ""}</div>
      <h3>${A.esc(p.producto)}</h3>
      <div class="qty">${p.cantidad === null || p.cantidad === undefined ? "—" : F.num(p.cantidad)} <small>${A.esc(p.unidad || "")}</small></div>
      <div class="pp">${pp}</div>
      <div class="foot"><span>${p.responsable ? `<i class="bi bi-person"></i> ${A.esc(p.responsable)}` : `<span class="text-danger"><i class="bi bi-person-exclamation"></i> Responsable a definir</span>`}</span>${A.tag(ESTADO[p.estado_clave] || "otro", p.estado)}</div>
    </article>`;
  }

  A.page(async ({ fresh }) => {
    const d = await A.api("menu", { fresh });
    const kpi = (label, value, icon, tone = "") => `<div class="kpi"><div class="k-top"><span class="k-label">${label}</span><span class="k-icon ${tone}"><i class="bi ${icon}"></i></span></div><div class="k-value">${value}</div></div>`;
    const kgTotal = d.momentos.reduce((s, m) => s + (m.consumo && m.consumo.kg ? Number(m.consumo.kg) : 0), 0);
    const ltTotal = d.momentos.reduce((s, m) => s + (m.consumo && m.consumo.litros ? Number(m.consumo.litros) : 0), 0);
    A.set("#kpis", [
      kpi("Comensales (personas)", F.int(d.personas), "bi-people-fill"),
      kpi("Productos", F.int(d.totales.productos), "bi-basket2", "orange"),
      kpi("Kilos totales", F.num(kgTotal, 1) + " kg", "bi-box-seam", "gold"),
      kpi("Litros de bebida", ltTotal ? F.num(ltTotal, 1) + " L" : "—", "bi-cup-straw"),
      kpi("Sin responsable", F.int(d.totales.sin_responsable), "bi-person-exclamation", d.totales.sin_responsable ? "alert" : ""),
    ].join(""));
    A.set("#aviso", d.totales.productos ? "" : `<div class="notice warn"><i class="bi bi-info-circle"></i><div>vw_Compras no devolvió productos para este evento.</div></div>`);
    A.set("#momentos", d.momentos.map((m) => {
      const c = m.consumo;
      const stats = c ? [
        c.kg ? `<span class="chip"><i class="bi bi-box-seam"></i>${F.num(c.kg, 2)} kg</span>` : "",
        c.litros ? `<span class="chip"><i class="bi bi-droplet"></i>${F.num(c.litros, 1)} L</span>` : "",
        c.g_x_persona ? `<span class="chip"><i class="bi bi-person"></i>${F.int(c.g_x_persona)} g/persona</span>` : "",
        c.costo_estimado !== null && c.costo_estimado !== undefined ? `<span class="chip"><i class="bi bi-cash"></i>${F.money0(c.costo_estimado)}</span>` : "",
      ].join("") : "";
      return `<section class="momento"><div class="momento-head"><span class="m-icon"><i class="bi ${m.icono}" aria-hidden="true"></i></span>
        <div><h2>${A.esc(m.momento)}</h2><small class="text-3">${m.productos.length} producto(s)</small></div><div class="stats">${stats}</div></div>
        ${m.productos.length ? `<div class="dish-grid">${m.productos.map(dish).join("")}</div>` : A.na("A definir", "Todavía no hay productos cargados para este momento.")}
      </section>`;
    }).join(""));
  });
})();
