import { BadRequestException, Injectable } from "@nestjs/common";
import {
  closingState,
  computeDivision,
  fmtMoney,
  type ClosingDTO,
  type DivisionPersonInput,
  type DivisionResult,
  type ExpenseDTO,
  type ExpenseInput,
  type PaymentDTO,
  type PaymentInput,
  type UpdateExpenseInput,
} from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import { EventsService } from "../events/events.service";
import { ItemsService } from "../items/items.service";
import { found, num, numOrNull, personName, toDate, ymd } from "../common/util";

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsService,
    private readonly items: ItemsService
  ) {}

  // ── Gastos ──
  async listExpenses(eventId: string): Promise<ExpenseDTO[]> {
    await this.events.get(eventId);
    const rows = await this.prisma.expense.findMany({
      where: { eventId },
      include: { paidBy: { select: { firstName: true, lastName: true } } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    });
    return rows.map((e) => ({
      id: e.id,
      date: ymd(e.date)!,
      category: e.category,
      description: e.description,
      vendor: e.vendor,
      amount: num(e.amount),
      sharedAmount: e.sharedAmount === null ? null : num(e.sharedAmount),
      method: e.method,
      paidById: e.paidById,
      paidBy: e.paidBy ? personName(e.paidBy) : null,
    }));
  }

  async createExpense(eventId: string, dto: ExpenseInput, actor: string) {
    await this.events.get(eventId);
    checkShared(dto.amount, dto.sharedAmount);
    const e = await this.prisma.expense.create({
      data: { ...dto, eventId, date: toDate(dto.date), createdById: actor },
    });
    await this.audit.log(actor, "create", "expense", e.id);
    return e;
  }

  async updateExpense(id: string, dto: UpdateExpenseInput, actor: string) {
    const cur = found(await this.prisma.expense.findUnique({ where: { id } }), "Gasto");
    checkShared(
      dto.amount ?? num(cur.amount),
      dto.sharedAmount !== undefined
        ? dto.sharedAmount
        : cur.sharedAmount === null
          ? null
          : num(cur.sharedAmount)
    );
    const e = await this.prisma.expense.update({
      where: { id },
      data: { ...dto, date: dto.date ? toDate(dto.date) : undefined },
    });
    await this.audit.log(actor, "update", "expense", id);
    return e;
  }

  async removeExpense(id: string, actor: string) {
    found(await this.prisma.expense.findUnique({ where: { id } }), "Gasto");
    await this.prisma.expense.delete({ where: { id } });
    await this.audit.log(actor, "delete", "expense", id);
    return { ok: true };
  }

  // ── Pagos ──
  async listPayments(eventId: string): Promise<PaymentDTO[]> {
    await this.events.get(eventId);
    const rows = await this.prisma.payment.findMany({
      where: { eventId },
      include: { person: { select: { firstName: true, lastName: true } } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    });
    return rows.map((p) => ({
      id: p.id,
      personId: p.personId,
      person: personName(p.person),
      type: p.type,
      amount: num(p.amount),
      date: ymd(p.date)!,
      method: p.method,
      notes: p.notes,
    }));
  }

  async createPayment(eventId: string, dto: PaymentInput, actor: string) {
    await this.events.get(eventId);
    found(await this.prisma.person.findUnique({ where: { id: dto.personId } }), "Persona");
    const p = await this.prisma.payment.create({
      data: { ...dto, eventId, date: toDate(dto.date), createdById: actor },
    });
    await this.audit.log(actor, "create", "payment", p.id);
    return p;
  }

  async removePayment(id: string, actor: string) {
    found(await this.prisma.payment.findUnique({ where: { id } }), "Pago");
    await this.prisma.payment.delete({ where: { id } });
    await this.audit.log(actor, "delete", "payment", id);
    return { ok: true };
  }

  // ── División ──
  async totalExpenses(eventId: string): Promise<number> {
    const agg = await this.prisma.expense.aggregate({ where: { eventId }, _sum: { amount: true } });
    return num(agg._sum.amount);
  }

  /** Parte de los gastos que se divide entre todos (sharedAmount o el monto entero). */
  async sharedExpenses(eventId: string): Promise<number> {
    const rows = await this.prisma.expense.findMany({
      where: { eventId },
      select: { amount: true, sharedAmount: true },
    });
    return rows.reduce((s, e) => s + num(e.sharedAmount ?? e.amount), 0);
  }

  async division(eventId: string): Promise<DivisionResult> {
    const event = await this.events.get(eventId);
    const [attendances, payments, advances, total, shared] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { eventId },
        include: { person: { include: { area: { select: { name: true } } } } },
      }),
      this.prisma.payment.groupBy({
        by: ["personId", "type"],
        where: { eventId },
        _sum: { amount: true },
      }),
      this.prisma.expense.groupBy({
        by: ["paidById"],
        where: { eventId, paidById: { not: null } },
        _sum: { amount: true },
      }),
      this.totalExpenses(eventId),
      this.sharedExpenses(eventId),
    ]);

    const map = new Map<string, DivisionPersonInput>();
    for (const a of attendances) {
      const contributes = a.status === "CONFIRMED" && a.contributes;
      map.set(a.personId, {
        personId: a.personId,
        name: personName(a.person),
        area: a.person.area?.name ?? null,
        contributes,
        attending: a.status === "CONFIRMED",
        headcount: a.status === "CONFIRMED" ? 1 + a.companions : 0,
        exemptReason: a.status === "CONFIRMED" && !a.contributes ? a.exemptReason : null,
        units: contributes ? 1 + (event.chargeCompanions ? a.companions : 0) : 0,
        paid: 0,
        advances: 0,
        reimbursed: 0,
        donated: 0,
      });
    }
    // Quien tiene plata registrada pero no está en la lista igual aparece.
    const missing = new Set<string>();
    for (const p of payments) if (!map.has(p.personId)) missing.add(p.personId);
    for (const a of advances) if (a.paidById && !map.has(a.paidById)) missing.add(a.paidById);
    if (missing.size) {
      const extra = await this.prisma.person.findMany({
        where: { id: { in: [...missing] } },
        include: { area: { select: { name: true } } },
      });
      for (const p of extra) {
        map.set(p.id, {
          personId: p.id,
          name: personName(p),
          area: p.area?.name ?? null,
          contributes: false,
          units: 0,
          paid: 0,
          advances: 0,
          reimbursed: 0,
          donated: 0,
        });
      }
    }
    for (const p of payments) {
      const row = map.get(p.personId)!;
      if (p.type === "QUOTA") row.paid += num(p._sum.amount);
      else if (p.type === "DONATION") row.donated = (row.donated ?? 0) + num(p._sum.amount);
      else row.reimbursed += num(p._sum.amount);
    }
    for (const a of advances) {
      if (a.paidById) map.get(a.paidById)!.advances += num(a._sum.amount);
    }

    const people = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
    return computeDivision(people, total, numOrNull(event.quotaOverride), shared);
  }

  // ── Cierre ──
  async closing(eventId: string): Promise<ClosingDTO> {
    const event = await this.events.get(eventId);
    const [division, items, byCat, att] = await Promise.all([
      this.division(eventId),
      this.items.list(eventId),
      this.prisma.expense.groupBy({ by: ["category"], where: { eventId }, _sum: { amount: true } }),
      this.prisma.attendance.findMany({ where: { eventId, status: "CONFIRMED" } }),
    ]);
    const priced = items.filter((i) => i.estimatedCost !== null);
    const budget = priced.length ? priced.reduce((s, i) => s + (i.estimatedCost ?? 0), 0) : null;
    const attendedKnown = att.some((a) => a.attended !== null);
    const attended = attendedKnown ? att.filter((a) => a.attended).length : null;
    const t = division.totals;

    const obs: string[] = [...division.warnings];
    if (t.unpaidCount) obs.push(`${t.unpaidCount} persona(s) todavía no pagaron su cuota.`);
    if (t.partialCount) obs.push(`${t.partialCount} persona(s) pagaron solo una parte.`);
    if (t.pendingReimbursements)
      obs.push("Hay reintegros pendientes para quienes adelantaron plata en compras.");
    if (budget !== null && t.expenses > 0) {
      const dif = t.expenses - budget;
      obs.push(
        `El gasto real ${dif > 0 ? "superó" : "quedó por debajo de"} el presupuesto estimado en ${fmtMoney(Math.abs(dif))}.`
      );
    }
    if (attended !== null) obs.push(`Asistieron ${attended} de ${att.length} confirmados.`);
    else obs.push("Falta cargar la asistencia efectiva (en Asistentes, después del evento).");

    return {
      state: closingState(t),
      closedAt: event.closedAt ? event.closedAt.toISOString() : null,
      closingNotes: event.closingNotes,
      attendance: {
        confirmed: att.length,
        people: att.reduce((s, a) => s + 1 + a.companions, 0),
        attended,
      },
      budget,
      expenses: t.expenses,
      byCategory: byCat
        .map((c) => ({ category: c.category, amount: num(c._sum.amount) }))
        .sort((a, b) => b.amount - a.amount),
      division,
      observations: obs,
    };
  }
}

function checkShared(amount: number, shared: number | null | undefined) {
  if (shared !== null && shared !== undefined && (shared < 0 || shared > amount))
    throw new BadRequestException("La parte que se divide no puede superar el monto del gasto");
}
