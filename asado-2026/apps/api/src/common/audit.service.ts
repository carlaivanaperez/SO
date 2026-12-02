import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

// Auditoría mínima: quién hizo qué sobre qué entidad (sin datos personales).
@Injectable()
export class AuditService {
  private readonly logger = new Logger("Audit");
  constructor(private readonly prisma: PrismaService) {}

  async log(userId: string | null, action: string, entity: string, entityId?: string | null) {
    try {
      await this.prisma.auditLog.create({
        data: { userId, action, entity, entityId: entityId ?? null },
      });
    } catch (e) {
      // La auditoría nunca debe romper la operación principal.
      this.logger.warn(`No se pudo registrar auditoría (${action} ${entity})`);
    }
  }
}
