import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Ip,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { RolesGuard } from "./roles.guard";
import { Roles } from "./roles.decorator";
import { CurrentUser } from "./current-user.decorator";
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateUserSchema,
  type ChangePasswordInput,
  type JwtPayload,
  type LoginInput,
  type RegisterInput,
  type UpdateUserInput,
} from "@asado/shared";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("login")
  login(@Body(new ZodValidationPipe(loginSchema)) dto: LoginInput, @Ip() ip: string) {
    return this.auth.login(dto, ip);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: JwtPayload) {
    return this.auth.currentUser(user.sub);
  }

  @Post("password")
  @UseGuards(JwtAuthGuard)
  changePassword(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(changePasswordSchema)) dto: ChangePasswordInput
  ) {
    return this.auth.changePassword(user.sub, dto);
  }

  // ── Gestión de usuarios: solo ADMIN ──
  @Get("users")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN")
  listUsers() {
    return this.auth.listUsers();
  }

  @Post("users")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN")
  register(
    @Body(new ZodValidationPipe(registerSchema)) dto: RegisterInput,
    @CurrentUser() user: JwtPayload
  ) {
    return this.auth.register(dto, user.sub);
  }

  @Patch("users/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("ADMIN")
  updateUser(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) dto: UpdateUserInput,
    @CurrentUser() user: JwtPayload
  ) {
    // Evita que un admin se quite el acceso a sí mismo (lockout).
    if (id === user.sub && (dto.active === false || (dto.role && dto.role !== "ADMIN"))) {
      throw new BadRequestException("No podés quitarte tu propio acceso de administración");
    }
    return this.auth.updateUser(id, dto, user.sub);
  }
}
