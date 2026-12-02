import { Injectable, NotFoundException } from "@nestjs/common";
import {
  menuMomentLabels,
  menuMomentOrder,
  type MenuMomentDTO,
  type PublicEventDTO,
} from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";
import { EventsService } from "../events/events.service";
import { ymd } from "../common/util";

// Página pública: SOLO datos generales. Nunca nombres de personas ni montos.
@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService
  ) {}

  async currentEvent(): Promise<PublicEventDTO> {
    const e = await this.events.current();
    if (!e) throw new NotFoundException("Todavía no hay evento publicado");
    const [confirmed, items] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { eventId: e.id, status: "CONFIRMED" },
        select: { companions: true },
      }),
      this.prisma.item.findMany({
        where: { eventId: e.id, moment: { not: "OTHER" } },
        select: { moment: true, name: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
    ]);
    const byMoment = new Map<MenuMomentDTO, string[]>();
    for (const i of items) {
      const list = byMoment.get(i.moment) ?? [];
      if (!list.includes(i.name)) list.push(i.name);
      byMoment.set(i.moment, list);
    }
    return {
      name: e.name,
      date: ymd(e.date)!,
      dinnerTime: e.dinnerTime,
      arrivalTime: e.arrivalTime,
      venue: e.venue,
      address: e.address,
      mapsUrl: e.mapsUrl,
      publicNotes: e.publicNotes,
      confirmedPeople: confirmed.reduce((s, a) => s + 1 + a.companions, 0),
      closed: !!e.closedAt,
      menu: menuMomentOrder
        .filter((m) => byMoment.has(m))
        .map((m) => ({ moment: m, label: menuMomentLabels[m], items: byMoment.get(m)! })),
    };
  }
}
