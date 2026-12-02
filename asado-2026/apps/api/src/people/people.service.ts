import { ConflictException, Injectable } from "@nestjs/common";
import type { AreaDTO, AreaInput, PersonDTO, PersonInput, UpdatePersonInput } from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import { found } from "../common/util";

type PersonRow = {
  id: string;
  firstName: string;
  lastName: string;
  areaId: string | null;
  area: { name: string } | null;
  email: string | null;
  phone: string | null;
  active: boolean;
};

const toPersonDTO = (p: PersonRow): PersonDTO => ({
  id: p.id,
  firstName: p.firstName,
  lastName: p.lastName,
  areaId: p.areaId,
  area: p.area?.name ?? null,
  email: p.email,
  phone: p.phone,
  active: p.active,
});

@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  // ── Áreas ──
  async listAreas(): Promise<AreaDTO[]> {
    const rows = await this.prisma.area.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { _count: { select: { people: true } } },
    });
    return rows.map((a) => ({
      id: a.id,
      name: a.name,
      sortOrder: a.sortOrder,
      people: a._count.people,
    }));
  }

  async createArea(dto: AreaInput, actor: string) {
    if (await this.prisma.area.findUnique({ where: { name: dto.name } })) {
      throw new ConflictException("Ya existe un área con ese nombre");
    }
    const a = await this.prisma.area.create({ data: dto });
    await this.audit.log(actor, "create", "area", a.id);
    return a;
  }

  async updateArea(id: string, dto: Partial<AreaInput>, actor: string) {
    found(await this.prisma.area.findUnique({ where: { id } }), "Área");
    const a = await this.prisma.area.update({ where: { id }, data: dto });
    await this.audit.log(actor, "update", "area", id);
    return a;
  }

  async deleteArea(id: string, actor: string) {
    found(await this.prisma.area.findUnique({ where: { id } }), "Área");
    // Las personas del área quedan "sin área" (onDelete: SetNull).
    await this.prisma.area.delete({ where: { id } });
    await this.audit.log(actor, "delete", "area", id);
    return { ok: true };
  }

  // ── Personas ──
  async listPeople(): Promise<PersonDTO[]> {
    const rows = await this.prisma.person.findMany({
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      include: { area: { select: { name: true } } },
    });
    return rows.map(toPersonDTO);
  }

  async createPerson(dto: PersonInput, actor: string): Promise<PersonDTO> {
    const p = await this.prisma.person.create({
      data: { ...dto, email: dto.email ?? null },
      include: { area: { select: { name: true } } },
    });
    await this.audit.log(actor, "create", "person", p.id);
    return toPersonDTO(p);
  }

  async updatePerson(id: string, dto: UpdatePersonInput, actor: string): Promise<PersonDTO> {
    found(await this.prisma.person.findUnique({ where: { id } }), "Persona");
    const p = await this.prisma.person.update({
      where: { id },
      data: dto,
      include: { area: { select: { name: true } } },
    });
    await this.audit.log(actor, "update", "person", id);
    return toPersonDTO(p);
  }

  async deletePerson(id: string, actor: string) {
    const p = found(
      await this.prisma.person.findUnique({
        where: { id },
        include: { _count: { select: { payments: true, expenses: true } } },
      }),
      "Persona"
    );
    // No borramos a quien tiene plata registrada: se perdería el historial.
    if (p._count.payments > 0 || p._count.expenses > 0) {
      throw new ConflictException(
        "La persona tiene pagos o gastos registrados. Desactivala en lugar de borrarla."
      );
    }
    await this.prisma.person.delete({ where: { id } });
    await this.audit.log(actor, "delete", "person", id);
    return { ok: true };
  }
}
