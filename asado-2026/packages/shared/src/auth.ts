import { z } from "zod";

export const userRoleSchema = z.enum(["ADMIN", "ORGANIZER", "VIEWER"]);
export type UserRoleDTO = z.infer<typeof userRoleSchema>;

/** Nombres de los roles de cara al usuario (es-AR). */
export const roleLabels: Record<UserRoleDTO, string> = {
  ADMIN: "Administración",
  ORGANIZER: "Organización",
  VIEWER: "Consulta",
};

export const roleDescriptions: Record<UserRoleDTO, string> = {
  ADMIN: "Acceso total: evento, personas, tareas, compras, gastos, pagos, cierre y usuarios.",
  ORGANIZER:
    "Carga y edita todo lo del evento. Ve gastos y pagos individuales, la división y el cierre.",
  VIEWER: "Solo consulta: asistentes, tareas, menú, compras y totales. No ve montos individuales.",
};

/** Puede cargar y editar datos del evento. */
export const canEdit = (role: UserRoleDTO | undefined | null): boolean =>
  role === "ADMIN" || role === "ORGANIZER";

/** Puede ver gastos y pagos individuales, división y cierre. */
export const canSeeFinance = canEdit;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

const password = z
  .string()
  .min(10, "La contraseña debe tener al menos 10 caracteres")
  .max(200)
  .regex(/[A-Za-z]/, "Debe incluir letras")
  .regex(/[0-9]/, "Debe incluir números");

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password,
  name: z.string().trim().min(1).max(120),
  role: userRoleSchema.default("VIEWER"),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  role: userRoleSchema.optional(),
  active: z.boolean().optional(),
  password: password.optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const changePasswordSchema = z.object({
  current: z.string().min(1),
  next: password,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export type StaffUser = {
  id: string;
  email: string;
  name: string;
  role: UserRoleDTO;
  active: boolean;
};

/** Contenido del JWT que emite la API. */
export type JwtPayload = {
  sub: string;
  email: string;
  role: UserRoleDTO;
};

export type AuthResponse = {
  token: string;
  user: { id: string; email: string; name: string; role: UserRoleDTO };
};
