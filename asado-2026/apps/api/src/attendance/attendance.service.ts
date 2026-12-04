import { ConflictException, Injectable } from "@nestjs/common";
import type { AttendanceDTO, AttendanceInput, UpdateAttendanceInput } from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import { EventsService } from "../events/events.service";
import { found, personName, toDateOrNull, ymd } from "../common/util";

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsService
  ) {}

  async list(eventId: string): Promise<AttendanceDTO[]> {
    await this.events.get(eventId);
    const rows = await this.prisma.attendance.findMany({
      where: { eventId },
      include: {
        person: {
          include: {
            area: { select: { name: true } },
            assignments: {
              where: { task: { eventId } },
              include: { task: { select: { title: true } } },
            },
          },
        },
      },
      orderBy: [{ person: { lastName: "asc" } }, { person: { firstName: "asc" } }],
    });
    return rows.map((a) => ({
      id: a.id,
      personId: a.personId,
      name: personName(a.person),
      area: a.person.area?.name ?? null,
      status: a.status,
      companions: a.companions,
      people: a.status === "CONFIRMED" ? 1 + a.companions : 0,
      diet: a.diet,
      respondedAt: ymd(a.respondedAt),
      comment: a.comment,
      contributes: a.contributes,
      exemptReason: a.exemptReason,
      attended: a.attended,
      tasks: a.person.assignments.map((x) => x.task.title),
    }));
  }

  async create(eventId: string, dto: AttendanceInput, actor: string) {
    await this.events.get(eventId);
    found(await this.prisma.person.findUnique({ where: { id: dto.personId } }), "Persona");
    const exists = await this.prisma.attendance.findUnique({
      where: { eventId_personId: { eventId, personId: dto.personId } },
    });
    if (exists) throw new ConflictException("Esa persona ya está en la lista del evento");
    const a = await this.prisma.attendance.create({
      data: {
        ...dto,
        eventId,
        respondedAt: toDateOrNull(dto.respondedAt) ?? null,
        attended: dto.attended ?? null,
      },
    });
    await this.audit.log(actor, "create", "attendance", a.id);
    return a;
  }

  /** Agrega como "Pendiente" a todas las personas activas que no estén en la lista. */
  async inviteAll(eventId: string, actor: string) {
    await this.events.get(eventId);
    const people = await this.prisma.person.findMany({
      where: { active: true, attendances: { none: { eventId } } },
      select: { id: true },
    });
    if (people.length) {
      await this.prisma.attendance.createMany({
        data: people.map((p) => ({ eventId, personId: p.id })),
        skipDuplicates: true,
      });
    }
    await this.audit.log(actor, "invite_all", "attendance", eventId);
    return { added: people.length };
  }

  async update(id: string, dto: UpdateAttendanceInput, actor: string) {
    found(await this.prisma.attendance.findUnique({ where: { id } }), "Asistencia");
    const a = await this.prisma.attendance.update({
      where: { id },
      data: { ...dto, respondedAt: toDateOrNull(dto.respondedAt) },
    });
    await this.audit.log(actor, "update", "attendance", id);
    return a;
  }

  async remove(id: string, actor: string) {
    found(await this.prisma.attendance.findUnique({ where: { id } }), "Asistencia");
    await this.prisma.attendance.delete({ where: { id } });
    await this.audit.log(actor, "delete", "attendance", id);
    return { ok: true };
  }
}
