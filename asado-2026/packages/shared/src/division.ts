// Cálculo de la división del dinero. Funciones puras (sin DB) para poder
// testearlas y reusarlas en API y web. Se trabaja en CENTAVOS enteros para no
// arrastrar errores de punto flotante.
//
// Definiciones:
//   cuota      = monto que le corresponde a cada persona que aporta
//                (fija del evento, o gastos / unidades que aportan).
//   unidades   = 1 + acompañantes (si el evento cobra acompañantes), si aporta.
//   pagado     = suma de pagos de cuota de la persona.
//   adelanto   = gastos que la persona pagó de su bolsillo (Expense.paidById).
//   reintegrado= plata que la organización ya le devolvió.
//   cubierto   = pagado + adelanto − reintegrado
//   saldo      = cubierto − cuota  (negativo = debe; positivo = hay que reintegrarle)
//   caja       = recaudado − (gastos − adelantos) − reintegrados
//   balance    = caja + deuda pendiente − reintegros pendientes  (≈ 0 si cierra)

export type DivisionPersonInput = {
  personId: string;
  name: string;
  area: string | null;
  contributes: boolean;
  units: number; // 1 + acompañantes (o 1)
  paid: number; // pesos
  advances: number;
  reimbursed: number;
};

export type PaymentState = "PAID" | "PARTIAL" | "UNPAID" | "NO_QUOTA";
export const paymentStateLabels: Record<PaymentState, string> = {
  PAID: "Pagó",
  PARTIAL: "Pago parcial",
  UNPAID: "No pagó",
  NO_QUOTA: "Sin cuota",
};

export type DivisionRow = {
  personId: string;
  name: string;
  area: string | null;
  contributes: boolean;
  units: number;
  quota: number;
  paid: number;
  advances: number;
  reimbursed: number;
  covered: number;
  balance: number;
  debt: number;
  pendingReimbursement: number;
  state: PaymentState;
};

export type DivisionTotals = {
  participants: number;
  contributors: number;
  units: number;
  quotaPerUnit: number | null;
  quotaSource: "fixed" | "computed";
  quotaSum: number;
  expenses: number;
  collected: number;
  advances: number;
  reimbursed: number;
  pendingDebt: number;
  pendingReimbursements: number;
  cash: number;
  balance: number;
  collectedPct: number | null;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
};

export type DivisionResult = { rows: DivisionRow[]; totals: DivisionTotals; warnings: string[] };

const c = (n: number): number => Math.round(n * 100); // a centavos
const p = (cents: number): number => cents / 100; // a pesos
/** Tolerancia: diferencias de hasta $1 se consideran saldadas (redondeos). */
const TOLERANCE = 100;

export function computeDivision(
  people: DivisionPersonInput[],
  totalExpenses: number,
  quotaOverride: number | null
): DivisionResult {
  const expensesC = c(totalExpenses);
  const contributorUnits = people.filter((x) => x.contributes).reduce((s, x) => s + x.units, 0);

  let quotaC: number | null;
  let quotaSource: "fixed" | "computed";
  if (quotaOverride !== null && quotaOverride !== undefined) {
    quotaC = c(quotaOverride);
    quotaSource = "fixed";
  } else {
    quotaSource = "computed";
    // Redondeo hacia arriba al peso: que la caja nunca quede corta.
    quotaC = contributorUnits > 0 ? Math.ceil(expensesC / contributorUnits / 100) * 100 : null;
  }

  const rows: DivisionRow[] = people.map((x) => {
    const quota = x.contributes && quotaC !== null ? quotaC * x.units : 0;
    const paid = c(x.paid);
    const adv = c(x.advances);
    const reimb = c(x.reimbursed);
    const covered = paid + adv - reimb;
    const bal = covered - quota;
    let state: PaymentState;
    if (quota <= 0) state = "NO_QUOTA";
    else if (bal >= -TOLERANCE) state = "PAID";
    else if (covered > 0) state = "PARTIAL";
    else state = "UNPAID";
    return {
      personId: x.personId,
      name: x.name,
      area: x.area,
      contributes: x.contributes,
      units: x.units,
      quota: p(quota),
      paid: p(paid),
      advances: p(adv),
      reimbursed: p(reimb),
      covered: p(covered),
      balance: p(bal),
      debt: bal < -TOLERANCE ? p(-bal) : 0,
      pendingReimbursement: bal > TOLERANCE ? p(bal) : 0,
      state,
    };
  });

  const sum = (f: (r: DivisionRow) => number) => rows.reduce((s, r) => s + c(f(r)), 0);
  const collected = sum((r) => r.paid);
  const advances = sum((r) => r.advances);
  const reimbursed = sum((r) => r.reimbursed);
  const debt = sum((r) => r.debt);
  const pendReimb = sum((r) => r.pendingReimbursement);
  const quotaSum = sum((r) => r.quota);
  const coveredUseful = rows.reduce(
    (s, r) => (r.quota > 0 ? s + Math.max(0, Math.min(c(r.covered), c(r.quota))) : s),
    0
  );
  const cash = collected - (expensesC - advances) - reimbursed;
  const balance = cash + debt - pendReimb;

  const warnings: string[] = [];
  if (quotaSource === "fixed" && Math.abs(quotaSum - expensesC) > 100 * Math.max(1, rows.length)) {
    warnings.push(
      `La suma de cuotas (${p(quotaSum)}) difiere del total de gastos (${p(expensesC)}): revisar la cuota fija.`
    );
  }
  if (contributorUnits === 0 && expensesC > 0) {
    warnings.push("Hay gastos pero nadie marcado como aportante: no se puede calcular la cuota.");
  }

  return {
    rows,
    totals: {
      participants: rows.length,
      contributors: rows.filter((r) => r.contributes).length,
      units: contributorUnits,
      quotaPerUnit: quotaC === null ? null : p(quotaC),
      quotaSource,
      quotaSum: p(quotaSum),
      expenses: p(expensesC),
      collected: p(collected),
      advances: p(advances),
      reimbursed: p(reimbursed),
      pendingDebt: p(debt),
      pendingReimbursements: p(pendReimb),
      cash: p(cash),
      balance: p(balance),
      collectedPct: quotaSum > 0 ? Math.round((coveredUseful / quotaSum) * 1000) / 10 : null,
      paidCount: rows.filter((r) => r.state === "PAID").length,
      partialCount: rows.filter((r) => r.state === "PARTIAL").length,
      unpaidCount: rows.filter((r) => r.state === "UNPAID").length,
    },
    warnings,
  };
}

/** Estado del cierre a partir de la división. */
export function closingState(t: DivisionTotals | null): "OPEN" | "CLOSED" | "NO_DATA" {
  if (!t || t.expenses === 0) return "NO_DATA";
  if (Math.abs(t.balance) <= 1 && t.pendingDebt === 0 && t.pendingReimbursements === 0)
    return "CLOSED";
  return "OPEN";
}
