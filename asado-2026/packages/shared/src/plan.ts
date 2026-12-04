// "Plan" de datos del evento: asistencia y excepciones, cuota fija, gastos,
// pagos, reintegros y donaciones, aplicado contra la API de forma IDEMPOTENTE.
// Lo usan la pantalla del panel (Gastos → Importar) y tools/apply_plan.mjs.
//
// Reglas para no duplicar:
//   - Asistencia: se actualiza la fila de la persona (o se crea si no estaba).
//   - Gasto: ya cargado si existe otro con la misma descripción y monto.
//   - Pago/reintegro/donación: ya cargado si coincide persona + tipo + monto + notas.
// Antes de escribir se valida que TODOS los nombres se resuelvan a una única
// persona; si alguno falla no se escribe nada.
import { z } from "zod";
import { attendanceStatusSchema, paymentTypeSchema } from "./event";
import type { AttendanceDTO, EventDTO, ExpenseDTO, PaymentDTO, PersonDTO } from "./views";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "fecha AAAA-MM-DD");
export const planSchema = z.object({
  event: z
    .object({
      quotaOverride: z.number().positive().nullable().optional(),
      chargeCompanions: z.boolean().optional(),
    })
    .optional(),
  attendance: z
    .array(
      z.object({
        person: z.string().min(1),
        status: attendanceStatusSchema.optional(),
        companions: z.number().int().min(0).max(20).optional(),
        contributes: z.boolean().optional(),
        exemptReason: z.string().max(200).nullable().optional(),
        comment: z.string().max(500).nullable().optional(),
        attended: z.boolean().nullable().optional(),
      })
    )
    .default([]),
  expenses: z
    .array(
      z.object({
        date: day,
        category: z.string().min(1).max(60),
        description: z.string().min(1).max(200),
        amount: z.number().positive(),
        sharedAmount: z.number().min(0).nullable().optional(),
        vendor: z.string().max(120).nullable().optional(),
        method: z.string().max(40).nullable().optional(),
        paidBy: z.string().nullable().optional(),
      })
    )
    .default([]),
  /** Gastos cargados por error que hay que borrar (por descripción y monto). */
  removeExpenses: z
    .array(z.object({ description: z.string().min(1), amount: z.number().positive() }))
    .default([]),
  payments: z
    .array(
      z.object({
        person: z.string().min(1),
        type: paymentTypeSchema.default("QUOTA"),
        amount: z.number().positive(),
        date: day,
        method: z.string().max(40).nullable().optional(),
        notes: z.string().max(300).nullable().optional(),
      })
    )
    .default([]),
});
export type Plan = z.infer<typeof planSchema>;

/** Operaciones de la API que necesita el plan (el cliente web las tiene con estos nombres). */
export type PlanClient = {
  currentEvent(): Promise<EventDTO | null>;
  updateEvent(id: string, data: Record<string, unknown>): Promise<unknown>;
  people(): Promise<PersonDTO[]>;
  attendance(ev: string): Promise<AttendanceDTO[]>;
  createAttendance(ev: string, data: never): Promise<unknown>;
  updateAttendance(id: string, data: never): Promise<unknown>;
  expenses(ev: string): Promise<ExpenseDTO[]>;
  createExpense(ev: string, data: never): Promise<unknown>;
  updateExpense(id: string, data: never): Promise<unknown>;
  payments(ev: string): Promise<PaymentDTO[]>;
  createPayment(ev: string, data: never): Promise<unknown>;
  deleteExpense(id: string): Promise<unknown>;
};

export type PlanStep = {
  kind: "event" | "attendance" | "expense" | "payment" | "remove";
  text: string;
};
export type PlanResult = {
  ok: boolean;
  errors: string[];
  matches: { name: string; person: string }[];
  steps: PlanStep[];
  unchanged: number;
};

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const fullName = (p: PersonDTO) => `${p.firstName} ${p.lastName}`;
const sameMoney = (a: number, b: number) => Math.abs(a - b) < 0.005;
const money = (n: number) =>
  `$${n.toLocaleString("es-AR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function resolvePerson(people: PersonDTO[], name: string): PersonDTO {
  const q = norm(name);
  const exact = people.filter((p) => norm(fullName(p)) === q);
  if (exact.length === 1) return exact[0]!;
  const tokens = q.split(" ");
  const partial = people.filter((p) => {
    const words = norm(fullName(p)).split(" ");
    return tokens.every((t) => words.includes(t));
  });
  if (partial.length === 1) return partial[0]!;
  throw new Error(
    partial.length
      ? `"${name}" es ambiguo: ${partial.map(fullName).join(", ")}`
      : `"${name}" no coincide con ninguna persona cargada`
  );
}

/** Aplica el plan. Con dryRun solo calcula qué haría (no escribe). */
export async function applyPlan(
  client: PlanClient,
  input: unknown,
  { dryRun }: { dryRun: boolean }
): Promise<PlanResult> {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join(".") || "archivo"}: ${i.message}`),
      matches: [],
      steps: [],
      unchanged: 0,
    };
  }
  const plan = parsed.data;
  const event = await client.currentEvent();
  if (!event)
    return { ok: false, errors: ["No hay evento actual"], matches: [], steps: [], unchanged: 0 };
  const people = await client.people();

  // 1. Nombres
  const names = new Set<string>([
    ...plan.attendance.map((a) => a.person),
    ...plan.expenses.map((e) => e.paidBy).filter((x): x is string => !!x),
    ...plan.payments.map((p) => p.person),
  ]);
  const ids = new Map<string, PersonDTO>();
  const errors: string[] = [];
  for (const n of names) {
    try {
      ids.set(n, resolvePerson(people, n));
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  const matches = [...ids].map(([name, p]) => ({ name, person: fullName(p) }));
  if (errors.length) return { ok: false, errors, matches, steps: [], unchanged: 0 };

  const steps: PlanStep[] = [];
  let unchanged = 0;

  // 2. Evento
  if (plan.event) {
    const diff: Record<string, unknown> = {};
    if (plan.event.quotaOverride !== undefined && event.quotaOverride !== plan.event.quotaOverride)
      diff.quotaOverride = plan.event.quotaOverride;
    if (
      plan.event.chargeCompanions !== undefined &&
      event.chargeCompanions !== plan.event.chargeCompanions
    )
      diff.chargeCompanions = plan.event.chargeCompanions;
    if (Object.keys(diff).length) {
      steps.push({
        kind: "event",
        text:
          diff.quotaOverride !== undefined
            ? `Cuota fija: ${diff.quotaOverride === null ? "calculada" : money(diff.quotaOverride as number)}`
            : `Evento: ${JSON.stringify(diff)}`,
      });
      if (!dryRun) await client.updateEvent(event.id, diff);
    } else unchanged++;
  }

  // 3. Asistencia
  const attendance = await client.attendance(event.id);
  for (const a of plan.attendance) {
    const person = ids.get(a.person)!;
    const { person: _name, ...fields } = a;
    const cur = attendance.find((x) => x.personId === person.id);
    if (!cur) {
      steps.push({ kind: "attendance", text: `Agregar a la lista: ${fullName(person)}` });
      if (!dryRun)
        await client.createAttendance(event.id, { personId: person.id, ...fields } as never);
      continue;
    }
    const diff = Object.fromEntries(
      Object.entries(fields).filter(([k, v]) => (cur as Record<string, unknown>)[k] !== v)
    );
    if (!Object.keys(diff).length) {
      unchanged++;
      continue;
    }
    const parts: string[] = [];
    if (diff.status)
      parts.push(`estado ${diff.status === "CONFIRMED" ? "confirmado" : diff.status}`);
    if (diff.companions !== undefined) parts.push(`${diff.companions} acompañante(s)`);
    if (diff.contributes === false) parts.push("exceptuado de pagar");
    if (diff.contributes === true) parts.push("paga cuota");
    if (diff.exemptReason) parts.push(`motivo: ${diff.exemptReason}`);
    steps.push({ kind: "attendance", text: `${fullName(person)}: ${parts.join(", ") || "datos"}` });
    if (!dryRun) await client.updateAttendance(cur.id, diff as never);
  }

  // 4. Gastos
  const expenses = await client.expenses(event.id);
  for (const e of plan.expenses) {
    const existing = expenses.find(
      (x) => norm(x.description) === norm(e.description) && sameMoney(x.amount, e.amount)
    );
    if (existing) {
      const want = e.sharedAmount === undefined ? existing.sharedAmount : e.sharedAmount;
      if ((want ?? null) === (existing.sharedAmount ?? null)) {
        unchanged++;
        continue;
      }
      steps.push({
        kind: "expense",
        text: `Gasto ${e.description}: se divide ${want === null ? "todo" : money(want)} de ${money(e.amount)}`,
      });
      if (!dryRun) await client.updateExpense(existing.id, { sharedAmount: want } as never);
      continue;
    }
    const { paidBy, ...body } = e;
    const payer = paidBy ? ids.get(paidBy)! : null;
    steps.push({
      kind: "expense",
      text: `Gasto ${e.description}: ${money(e.amount)}${payer ? ` (adelanto de ${fullName(payer)})` : ""}`,
    });
    if (!dryRun)
      await client.createExpense(event.id, { ...body, paidById: payer?.id ?? null } as never);
  }

  // 4b. Gastos a borrar (cargados por error en una versión anterior del plan)
  for (const r of plan.removeExpenses) {
    const victims = expenses.filter(
      (x) => norm(x.description) === norm(r.description) && sameMoney(x.amount, r.amount)
    );
    if (!victims.length) {
      unchanged++;
      continue;
    }
    for (const v of victims) {
      steps.push({ kind: "remove", text: `Borrar gasto ${v.description}: ${money(v.amount)}` });
      if (!dryRun) await client.deleteExpense(v.id);
    }
  }

  // 5. Pagos, reintegros y donaciones
  const payments = await client.payments(event.id);
  const typeLabel = { QUOTA: "Pago de cuota", REIMBURSEMENT: "Reintegro", DONATION: "Donación" };
  for (const p of plan.payments) {
    const person = ids.get(p.person)!;
    const exists = payments.some(
      (x) =>
        x.personId === person.id &&
        x.type === p.type &&
        sameMoney(x.amount, p.amount) &&
        norm(x.notes) === norm(p.notes)
    );
    if (exists) {
      unchanged++;
      continue;
    }
    const { person: _name, ...body } = p;
    steps.push({
      kind: "payment",
      text: `${typeLabel[p.type]} ${fullName(person)}: ${money(p.amount)}${p.notes ? ` (${p.notes})` : ""}`,
    });
    if (!dryRun) await client.createPayment(event.id, { ...body, personId: person.id } as never);
  }

  return { ok: true, errors: [], matches, steps, unchanged };
}
