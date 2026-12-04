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
//   donación   = plata donada a la caja (Payment DONATION). No cubre cuota de nadie.
//   caja       = recaudado + donaciones − (gastos − adelantos) − reintegrados
//   a dividir  = parte de los gastos que se reparte (Expense.sharedAmount o el total);
//                la diferencia con los gastos reales la absorbe la organización.
//   saldo final= gastos a dividir − donaciones − cuotas (positivo = falta cubrir)
//   balance    = caja + deuda pendiente − reintegros pendientes
//              = cuotas + donaciones − gastos. Con cuota calculada da ≈ 0 (redondeo);
//                con cuota fija, si es negativo es la diferencia sin cubrir, que NO
//                se redistribuye automáticamente.

export type DivisionPersonInput = {
  personId: string;
  name: string;
  area: string | null;
  contributes: boolean;
  /** Confirmó asistencia (aunque no aporte). */
  attending?: boolean;
  /** Personas que representa la fila (1 + acompañantes), para contar comensales. */
  headcount?: number;
  exemptReason?: string | null;
  units: number; // 1 + acompañantes (o 1)
  paid: number; // pesos
  advances: number;
  reimbursed: number;
  donated?: number;
};

export type PaymentState = "PAID" | "PARTIAL" | "UNPAID" | "NO_QUOTA";
export const paymentStateLabels: Record<PaymentState, string> = {
  PAID: "Pagó",
  PARTIAL: "Pago parcial",
  UNPAID: "No pagó",
  NO_QUOTA: "Sin cuota",
};

/** Estado individual del comensal (lo que se muestra en la liquidación). */
export type ParticipantStatus =
  "PENDING_PAYMENT" | "PAID" | "EXEMPT" | "REIMB_PENDING" | "REIMB_DONE" | "NOT_ATTENDING";
export const participantStatusLabels: Record<ParticipantStatus, string> = {
  PENDING_PAYMENT: "Pendiente de pago",
  PAID: "Pagado",
  EXEMPT: "Exceptuado",
  REIMB_PENDING: "Reintegro pendiente",
  REIMB_DONE: "Reintegro realizado",
  NOT_ATTENDING: "No participa",
};

export type DivisionRow = {
  personId: string;
  name: string;
  area: string | null;
  contributes: boolean;
  exemptReason: string | null;
  headcount: number;
  units: number;
  quota: number;
  paid: number;
  advances: number;
  reimbursed: number;
  donated: number;
  covered: number;
  balance: number;
  debt: number;
  pendingReimbursement: number;
  state: PaymentState;
  status: ParticipantStatus;
};

export type DivisionTotals = {
  participants: number;
  contributors: number;
  units: number;
  quotaPerUnit: number | null;
  quotaSource: "fixed" | "computed";
  quotaSum: number;
  expenses: number;
  /** Gastos que se reparten entre todos (≤ gastos). */
  sharedExpenses: number;
  /** Gastos reales que absorbe la organización (gastos − a dividir). */
  absorbed: number;
  collected: number;
  advances: number;
  reimbursed: number;
  donations: number;
  pendingDebt: number;
  pendingReimbursements: number;
  cash: number;
  balance: number;
  /** Diferencia sin cubrir (gastos a dividir − donaciones − cuotas). Negativa = sobrante. */
  shortfall: number;
  exemptCount: number;
  /** Comensales (personas que asisten, con acompañantes). */
  diners: number;
  /** Comensales que pagan cuota (unidades) y exceptuados (con acompañantes). */
  exemptPeople: number;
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
  quotaOverride: number | null,
  sharedExpenses: number = totalExpenses
): DivisionResult {
  const expensesC = c(totalExpenses);
  const sharedC = c(sharedExpenses);
  const contributorUnits = people.filter((x) => x.contributes).reduce((s, x) => s + x.units, 0);

  let quotaC: number | null;
  let quotaSource: "fixed" | "computed";
  if (quotaOverride !== null && quotaOverride !== undefined) {
    quotaC = c(quotaOverride);
    quotaSource = "fixed";
  } else {
    quotaSource = "computed";
    // Redondeo hacia arriba al peso: que la caja nunca quede corta.
    quotaC = contributorUnits > 0 ? Math.ceil(sharedC / contributorUnits / 100) * 100 : null;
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
    const debt = bal < -TOLERANCE ? -bal : 0;
    const pendReimb = bal > TOLERANCE ? bal : 0;
    const attending = x.attending ?? x.contributes;
    let status: ParticipantStatus;
    if (debt > 0) status = "PENDING_PAYMENT";
    else if (pendReimb > 0) status = "REIMB_PENDING";
    else if (!x.contributes) status = attending ? "EXEMPT" : "NOT_ATTENDING";
    else if (reimb > 0) status = "REIMB_DONE";
    else status = "PAID";
    return {
      personId: x.personId,
      name: x.name,
      area: x.area,
      contributes: x.contributes,
      exemptReason: x.exemptReason ?? null,
      headcount: (x.attending ?? x.contributes) ? (x.headcount ?? Math.max(1, x.units)) : 0,
      units: x.units,
      quota: p(quota),
      paid: p(paid),
      advances: p(adv),
      reimbursed: p(reimb),
      donated: x.donated ?? 0,
      covered: p(covered),
      balance: p(bal),
      debt: p(debt),
      pendingReimbursement: p(pendReimb),
      state,
      status,
    };
  });

  const sum = (f: (r: DivisionRow) => number) => rows.reduce((s, r) => s + c(f(r)), 0);
  const collected = sum((r) => r.paid);
  const advances = sum((r) => r.advances);
  const reimbursed = sum((r) => r.reimbursed);
  const donations = sum((r) => r.donated);
  const debt = sum((r) => r.debt);
  const pendReimb = sum((r) => r.pendingReimbursement);
  const quotaSum = sum((r) => r.quota);
  const coveredUseful = rows.reduce(
    (s, r) => (r.quota > 0 ? s + Math.max(0, Math.min(c(r.covered), c(r.quota))) : s),
    0
  );
  const cash = collected + donations - (expensesC - advances) - reimbursed;
  const balance = cash + debt - pendReimb;
  const shortfall = sharedC - donations - quotaSum;
  const absorbed = expensesC - sharedC;

  const warnings: string[] = [];
  if (quotaSource === "fixed" && expensesC > 0) {
    const money = (cents: number) =>
      `$${p(Math.abs(cents)).toLocaleString("es-AR", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
    if (shortfall > 100)
      warnings.push(
        `Con la cuota fija queda una diferencia sin cubrir de ${money(shortfall)} (gastos a dividir − donaciones − cuotas). No se redistribuye automáticamente: decidir cómo cubrirla.`
      );
    else if (shortfall < -100)
      warnings.push(
        absorbed > 0
          ? `Cuotas y donaciones cubren lo que se divide y sobran ${money(shortfall)}, que compensan parte de los ${money(absorbed)} que absorbió la organización. Neto que pone la organización: ${money(Math.max(0, absorbed + shortfall))}.`
          : `Con la cuota fija sobran ${money(shortfall)} respecto de los gastos.`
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
      sharedExpenses: p(sharedC),
      absorbed: p(absorbed),
      collected: p(collected),
      advances: p(advances),
      reimbursed: p(reimbursed),
      donations: p(donations),
      pendingDebt: p(debt),
      pendingReimbursements: p(pendReimb),
      cash: p(cash),
      balance: p(balance),
      shortfall: p(shortfall),
      exemptCount: rows.filter((r) => r.status === "EXEMPT").length,
      diners: rows.reduce((s, r) => s + r.headcount, 0),
      exemptPeople: rows.filter((r) => !r.contributes).reduce((s, r) => s + r.headcount, 0),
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
  if (t.shortfall <= 1 && t.pendingDebt === 0 && t.pendingReimbursements === 0) return "CLOSED";
  return "OPEN";
}
