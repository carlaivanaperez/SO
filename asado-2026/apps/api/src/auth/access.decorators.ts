import { applyDecorators, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { RolesGuard } from "./roles.guard";
import { Roles } from "./roles.decorator";

/** Cualquier usuario logueado (incluye Consulta). */
export const Authed = () => applyDecorators(UseGuards(JwtAuthGuard));
/** Carga/edición y finanzas individuales: Administración u Organización. */
export const Editor = () =>
  applyDecorators(UseGuards(JwtAuthGuard, RolesGuard), Roles("ADMIN", "ORGANIZER"));
