import { Injectable } from "@nestjs/common";
import type { Alert, SummaryDTO } from "@asado/shared";
import { fmtMoney } from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";
import { EventsService, toEventDTO } from "../events/events.service";
import { ItemsService } from "../items/items.service";
import { FinanceService } from "../finance/finance.service";

const DAY_MS = 86_400_000;

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly items: ItemsService,
    private readonly finance: FinanceService
  ) {}

  /** Resumen agregado: lo ve cualquier usuario logueado (sin montos individuales). */
  async summary(eventId: string): Promise<SummaryDTO> {
    const event = await this.events.get(eventId);
    const [att, tasks, items, division] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { eventId },
        include: {
          person: { include: { area: true, assignments: { where: { task: { eventId } } } } },
        },
      }),
      this.prisma.task.findMany({
        where: { eventId },
        include: { _count: { select: { assignments: true } } },
      }),
      this.items.list(eventId),
      this.finance.division(eventId),
    ]);

    const confirmed = att.filter((a) => a.status === "CONFIRMED");
    const people = confirmed.reduce((s, a) => s + 1 + a.companions, 0);

    const byAreaMap = new Map<string, { confirmed: number; people: number }>();
    for (const a of confirmed) {
      const k = a.person.area?.name ?? "Sin área";
      const v = byAreaMap.get(k) ?? { confirmed: 0, people: 0 };
      v.confirmed += 1;
      v.people += 1 + a.companions;
      byAreaMap.set(k, v);
    }
    const dietMap = new Map<string, number>();
    for (const a of confirmed) {
      const k = a.diet || "Sin dato";
      dietMap.set(k, (dietMap.get(k) ?? 0) + 1 + a.companions);
    }

    const uncoveredSlots = tasks.reduce(
      (s, t) => s + Math.max(0, t.slots - t._count.assignments),
      0
    );
    const confirmedWithoutTask = confirmed.filter((a) => a.person.assignments.length === 0).length;
    const priced = items.filter((i) => i.estimatedCost !== null);
    const budget = priced.length ? priced.reduce((s, i) => s + (i.estimatedCost ?? 0), 0) : null;
    const t = division.totals;
    const base = t.expenses > 0 ? t.expenses : budget;

    const alerts: Alert[] = [];
    const pending = att.filter((a) => a.status === "PENDING").length;
    // Misma cuenta que la web: hasta la hora de la cena, en hora argentina (UTC−3).
    const dinner = new Date(
      `${event.date.toISOString().slice(0, 10)}T${event.dinnerTime}:00-03:00`
    );
    const daysLeft = Math.floor((dinner.getTime() - Date.now()) / DAY_MS);
    if (pending && daysLeft <= 7 && daysLeft >= 0)
      alerts.push({
        level: "warning",
        text: `${pending} persona(s) sin responder y faltan ${daysLeft} día(s).`,
      });
    if (uncoveredSlots)
      alerts.push({
        level: "critical",
        text: `${uncoveredSlots} cupo(s) de tareas sin responsable.`,
      });
    const declinedAssigned = tasks.length
      ? att.filter((a) => a.status === "DECLINED" && a.person.assignments.length > 0).length
      : 0;
    if (declinedAssigned)
      alerts.push({
        level: "critical",
        text: `${declinedAssigned} persona(s) con tareas asignadas no asisten.`,
      });
    const noResp = items.filter((i) => !i.responsibleId && i.status !== "BOUGHT").length;
    if (noResp) alerts.push({ level: "warning", text: `${noResp} compra(s) sin responsable.` });
    const noPrice = items.filter((i) => i.unitPrice === null).length;
    if (noPrice)
      alerts.push({
        level: "info",
        text: `${noPrice} producto(s) sin precio: el presupuesto es parcial.`,
      });
    if (budget !== null && t.expenses > budget)
      alerts.push({
        level: "warning",
        text: `El gasto real supera el presupuesto en ${fmtMoney(t.expenses - budget)}.`,
      });
    for (const w of division.warnings) alerts.push({ level: "warning", text: w });

    return {
      event: toEventDTO(event),
      attendance: {
        invited: att.length,
        confirmed: confirmed.length,
        pending,
        declined: att.filter((a) => a.status === "DECLINED").length,
        people,
        byArea: [...byAreaMap.entries()]
          .map(([area, v]) => ({ area, ...v }))
          .sort((a, b) => b.people - a.people || a.area.localeCompare(b.area, "es")),
        diets: [...dietMap.entries()]
          .map(([diet, count]) => ({ diet, count }))
          .sort((a, b) => b.count - a.count),
      },
      tasks: {
        total: tasks.length,
        todo: tasks.filter((x) => x.status === "TODO").length,
        inProgress: tasks.filter((x) => x.status === "IN_PROGRESS").length,
        done: tasks.filter((x) => x.status === "DONE").length,
        uncoveredSlots,
        confirmedWithoutTask,
      },
      items: {
        total: items.length,
        bought: items.filter((i) => i.status === "BOUGHT").length,
        withoutResponsible: noResp,
      },
      economy: {
        budget,
        expenses: t.expenses,
        costPerPerson: base && people ? Math.round((base / people) * 100) / 100 : null,
        quotaPerUnit: t.quotaPerUnit,
        collectedPct: t.collectedPct,
      },
      alerts,
    };
  }
}
