import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import type { JwtPayload, UserRoleDTO } from "@asado/shared";
import { PrismaService } from "../prisma/prisma.service";

export type AuthedRequest = Request & { user?: JwtPayload };

// Verifica el JWT y relee el usuario en la base en cada request: si lo
// desactivaron o le cambiaron el rol, aplica de inmediato (no espera a que
// venza el token).
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new UnauthorizedException("Falta el token");
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(header.slice(7));
    } catch {
      throw new UnauthorizedException("Token inválido o expirado");
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, active: true },
    });
    if (!user || !user.active) throw new UnauthorizedException("Usuario inactivo");
    req.user = { sub: user.id, email: user.email, role: user.role as UserRoleDTO };
    return true;
  }
}
