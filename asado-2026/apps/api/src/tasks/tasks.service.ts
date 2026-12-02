import { Injectable } from "@nestjs/common";
import type { TaskDTO, TaskInput, UpdateTaskInput } from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import { EventsService } from "../events/events.service";
import { found, personName } from "../common/util";

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsService
  ) {}

  async list(eventId: string): Promise<TaskDTO[]> {
    await this.events.get(eventId);
    const rows = await this.prisma.task.findMany({
      where: { eventId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        assignments: {
          include: {
            person: { include: { attendances: { where: { eventId }, select: { status: true } } } },
          },
        },
      },
    });
    return rows.map((t) => ({
      id: t.id,
      title: t.title,
      slots: t.slots,
      status: t.status,
      notes: t.notes,
      sortOrder: t.sortOrder,
      people: t.assignments.map((a) => ({
        id: a.personId,
        name: personName(a.person),
        status: a.person.attendances[0]?.status ?? null,
      })),
      uncovered: Math.max(0, t.slots - t.assignments.length),
    }));
  }

  async create(eventId: string, dto: TaskInput, actor: string) {
    await this.events.get(eventId);
    const { personIds, ...data } = dto;
    const t = await this.prisma.task.create({
      data: {
        ...data,
        eventId,
        assignments: { create: personIds.map((personId) => ({ personId })) },
      },
    });
    await this.audit.log(actor, "create", "task", t.id);
    return t;
  }

  async update(id: string, dto: UpdateTaskInput, actor: string) {
    found(await this.prisma.task.findUnique({ where: { id } }), "Tarea");
    const { personIds, ...data } = dto;
    const t = await this.prisma.$transaction(async (tx) => {
      if (personIds) {
        await tx.taskAssignment.deleteMany({ where: { taskId: id } });
        await tx.taskAssignment.createMany({
          data: personIds.map((personId) => ({ taskId: id, personId })),
        });
      }
      return tx.task.update({ where: { id }, data });
    });
    await this.audit.log(actor, "update", "task", id);
    return t;
  }

  async remove(id: string, actor: string) {
    found(await this.prisma.task.findUnique({ where: { id } }), "Tarea");
    await this.prisma.task.delete({ where: { id } });
    await this.audit.log(actor, "delete", "task", id);
    return { ok: true };
  }
}
