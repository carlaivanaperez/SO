import { Injectable } from "@nestjs/common";
import type { ItemDTO, ItemInput, UpdateItemInput } from "@asado/shared";
import { menuMomentOrder } from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import { EventsService } from "../events/events.service";
import { found, num, numOrNull, personName } from "../common/util";

@Injectable()
export class ItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventsService
  ) {}

  async list(eventId: string): Promise<ItemDTO[]> {
    await this.events.get(eventId);
    const rows = await this.prisma.item.findMany({
      where: { eventId },
      include: { responsible: { select: { firstName: true, lastName: true } } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    const dto = rows.map((i) => {
      const unitPrice = numOrNull(i.unitPrice);
      return {
        id: i.id,
        moment: i.moment,
        category: i.category,
        name: i.name,
        presentation: i.presentation,
        quantity: num(i.quantity),
        unit: i.unit,
        unitPrice,
        estimatedCost:
          unitPrice === null ? null : Math.round(num(i.quantity) * unitPrice * 100) / 100,
        purchasedQty: numOrNull(i.purchasedQty),
        status: i.status,
        responsibleId: i.responsibleId,
        responsible: i.responsible ? personName(i.responsible) : null,
        inCalculator: i.inCalculator,
        sortOrder: i.sortOrder,
      };
    });
    // Orden: momento del menú, luego sortOrder.
    return dto.sort(
      (a, b) =>
        menuMomentOrder.indexOf(a.moment) - menuMomentOrder.indexOf(b.moment) ||
        a.sortOrder - b.sortOrder
    );
  }

  async create(eventId: string, dto: ItemInput, actor: string) {
    await this.events.get(eventId);
    const i = await this.prisma.item.create({ data: { ...dto, eventId } });
    await this.audit.log(actor, "create", "item", i.id);
    return i;
  }

  async update(id: string, dto: UpdateItemInput, actor: string) {
    found(await this.prisma.item.findUnique({ where: { id } }), "Ítem");
    const i = await this.prisma.item.update({ where: { id }, data: dto });
    await this.audit.log(actor, "update", "item", id);
    return i;
  }

  async remove(id: string, actor: string) {
    found(await this.prisma.item.findUnique({ where: { id } }), "Ítem");
    await this.prisma.item.delete({ where: { id } });
    await this.audit.log(actor, "delete", "item", id);
    return { ok: true };
  }
}
