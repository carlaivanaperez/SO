// Calculadora de cantidades: escala la distribución orientativa (armada para
// `basePeople` personas) a N comensales. Solo simula: no guarda nada.

export type CalcItem = {
  id: string;
  name: string;
  category: string;
  moment: string;
  quantity: number; // cantidad total para basePeople
  unit: string;
  unitPrice: number | null;
};

export type CalcGuide = { min: number; max: number; unit: string; note: string };

/** Guías por persona provistas por la organización. */
export const calcGuides: Record<string, CalcGuide> = {
  Carne: { min: 500, max: 550, unit: "g crudos por persona", note: "Incluye hueso y entradas." },
  Ensaladas: { min: 200, max: 260, unit: "g por persona", note: "" },
  Pan: { min: 110, max: 120, unit: "g por persona", note: "Aprox. 115 g." },
  Panificados: { min: 110, max: 120, unit: "g por persona", note: "Aprox. 115 g." },
  Postre: {
    min: 1,
    max: 1.15,
    unit: "porción por persona",
    note: "Una porción por persona más un margen.",
  },
};

export const isWeight = (unit: string): boolean =>
  ["kg", "kilo", "kilos"].includes(unit.toLowerCase());
export const isDiscrete = (unit: string): boolean =>
  !isWeight(unit) && !["l", "lt", "litro", "litros"].includes(unit.toLowerCase());

export type CalcLine = CalcItem & { perPerson: number; total: number; subtotal: number | null };

export function scaleItems(items: CalcItem[], basePeople: number, people: number): CalcLine[] {
  const n = Math.max(1, Math.floor(people));
  const base = Math.max(1, basePeople);
  return items.map((it) => {
    const perPerson = it.quantity / base;
    const raw = perPerson * n;
    // Unidades/porciones enteras hacia arriba; peso con 2 decimales.
    const total = isDiscrete(it.unit) ? Math.ceil(raw - 1e-9) : Math.round(raw * 100) / 100;
    const subtotal = it.unitPrice === null ? null : Math.round(total * it.unitPrice * 100) / 100;
    return { ...it, perPerson, total, subtotal };
  });
}

/** Valor por persona de un grupo (g para peso, unidades para el resto) y si está en la guía (±1 %). */
export function guideCheck(lines: CalcLine[], category: string) {
  const g = calcGuides[category];
  const weightG = lines.filter((l) => isWeight(l.unit)).reduce((s, l) => s + l.perPerson * 1000, 0);
  const units = lines.filter((l) => !isWeight(l.unit)).reduce((s, l) => s + l.perPerson, 0);
  const value = g && g.unit.startsWith("g") ? weightG : units;
  const inRange = g ? value >= g.min * 0.99 && value <= g.max * 1.01 : true;
  return { guide: g ?? null, value, inRange };
}
