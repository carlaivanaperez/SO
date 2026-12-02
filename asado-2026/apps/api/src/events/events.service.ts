import { Injectable, NotFoundException } from "@nestjs/common";
import type { Event } from "@asado/db";
import type { ClosingInput, EventDTO, EventInput, UpdateEventInput } from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import { numOrNull, toDate, ymd } from "../common/util";

export const toEventDTO = (e: Event): EventDTO => ({
  id: e.id,
  name: e.name,
  date: ymd(e.date)!,
  dinnerTime: e.dinnerTime,
  arrivalTime: e.arrivalTime,
  venue: e.venue,
  address: e.address,
  mapsUrl: e.mapsUrl,
  publicNotes: e.publicNotes,
  quotaOverride: numOrNull(e.quotaOverride),
  chargeCompanions: e.chargeCompanions,
  calcBasePeople: e.calcBasePeople,
  isCurrent: e.isCurrent,
  closedAt: e.closedAt ? e.closedAt.toISOString() : null,
  closingNotes: e.closingNotes,
});

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async list(): Promise<EventDTO[]> {
    const rows = await this.prisma.event.findMany({ orderBy: { date: "desc" } });
    return rows.map(toEventDTO);
  }

  /** Evento vigente: el marcado como actual, o el más reciente. */
  async current(): Promise<Event | null> {
    return (
      (await this.prisma.event.findFirst({ where: { isCurrent: true } })) ??
      (await this.prisma.event.findFirst({ orderBy: { date: "desc" } }))
    );
  }

  async get(id: string): Promise<Event> {
    const e = await this.prisma.event.findUnique({ where: { id } });
    if (!e) throw new NotFoundException("Evento no encontrado");
    return e;
  }

  async create(dto: EventInput, actorId: string): Promise<EventDTO> {
    const e = await this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent) await tx.event.updateMany({ data: { isCurrent: false } });
      return tx.event.create({
        data: { ...dto, date: toDate(dto.date), isCurrent: dto.isCurrent ?? false },
      });
    });
    await this.audit.log(actorId, "create", "event", e.id);
    return toEventDTO(e);
  }

  async update(id: string, dto: UpdateEventInput, actorId: string): Promise<EventDTO> {
    await this.get(id);
    const e = await this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent)
        await tx.event.updateMany({ where: { id: { not: id } }, data: { isCurrent: false } });
      return tx.event.update({
        where: { id },
        data: { ...dto, date: dto.date ? toDate(dto.date) : undefined },
      });
    });
    await this.audit.log(actorId, "update", "event", id);
    return toEventDTO(e);
  }

  async setClosing(id: string, dto: ClosingInput, actorId: string): Promise<EventDTO> {
    const prev = await this.get(id);
    const e = await this.prisma.event.update({
      where: { id },
      data: {
        closingNotes: dto.closingNotes,
        closedAt: dto.closed ? (prev.closedAt ?? new Date()) : null,
      },
    });
    await this.audit.log(actorId, dto.closed ? "close" : "reopen", "event", id);
    return toEventDTO(e);
  }
}
