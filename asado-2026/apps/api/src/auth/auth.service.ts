import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import { LoginThrottle } from "./throttle";
import type {
  AuthResponse,
  ChangePasswordInput,
  JwtPayload,
  LoginInput,
  RegisterInput,
  UpdateUserInput,
  UserRoleDTO,
} from "@asado/shared";
import type { UserRole } from "@asado/db";

const userSelect = { id: true, email: true, name: true, role: true, active: true } as const;

@Injectable()
export class AuthService {
  private readonly throttle = new LoginThrottle();
  // Hash ficticio para que un email inexistente tarde lo mismo (no revela si existe).
  private dummyHash: Promise<string> = argon2.hash("dummy-password-para-timing");

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService
  ) {}

  async login(dto: LoginInput, ip: string): Promise<AuthResponse> {
    const key = `${dto.email}|${ip}`;
    if (this.throttle.isLocked(key)) {
      throw new HttpException(
        "Demasiados intentos fallidos. Probá de nuevo en 10 minutos.",
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const hash = user?.passwordHash ?? (await this.dummyHash);
    const valid = await argon2.verify(hash, dto.password);
    if (!user || !user.active || !valid) {
      this.throttle.fail(key);
      await this.audit.log(user?.id ?? null, "login_failed", "user");
      throw new UnauthorizedException("Credenciales inválidas");
    }
    this.throttle.success(key);
    await this.audit.log(user.id, "login", "user", user.id);
    return this.buildResponse(user.id, user.email, user.name, user.role);
  }

  /** Revalida contra la base: un usuario desactivado o con otro rol pierde acceso al instante. */
  async currentUser(id: string) {
    return this.prisma.user.findUnique({ where: { id }, select: userSelect });
  }

  async register(dto: RegisterInput, actorId: string) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException("Ya existe un usuario con ese email");
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        name: dto.name,
        role: dto.role as UserRole,
        passwordHash: await argon2.hash(dto.password),
      },
      select: userSelect,
    });
    await this.audit.log(actorId, "create", "user", user.id);
    return user;
  }

  listUsers() {
    return this.prisma.user.findMany({ orderBy: { createdAt: "asc" }, select: userSelect });
  }

  async updateUser(id: string, dto: UpdateUserInput, actorId: string) {
    const user = await this.prisma.user.update({
      where: { id },
      data: {
        name: dto.name,
        role: dto.role as UserRole | undefined,
        active: dto.active,
        passwordHash: dto.password ? await argon2.hash(dto.password) : undefined,
      },
      select: userSelect,
    });
    await this.audit.log(actorId, "update", "user", id);
    return user;
  }

  async changePassword(id: string, dto: ChangePasswordInput) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || !(await argon2.verify(user.passwordHash, dto.current))) {
      throw new BadRequestException("La contraseña actual no es correcta");
    }
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await argon2.hash(dto.next) },
    });
    await this.audit.log(id, "change_password", "user", id);
    return { ok: true };
  }

  private async buildResponse(
    id: string,
    email: string,
    name: string,
    role: UserRole
  ): Promise<AuthResponse> {
    const payload: JwtPayload = { sub: id, email, role: role as UserRoleDTO };
    const token = await this.jwt.signAsync(payload);
    return { token, user: { id, email, name, role: role as UserRoleDTO } };
  }
}
