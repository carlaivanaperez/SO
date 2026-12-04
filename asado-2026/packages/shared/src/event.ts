import { z } from "zod";
import { dateOnly, timeHHmm, money, optText, id, quantity } from "./common";

// ─── Evento ──────────────────────────────────────────────────────
export const eventSchema = z.object({
  name: z.string().trim().min(1).max(150),
  date: dateOnly,
  dinnerTime: timeHHmm,
  arrivalTime: timeHHmm.optional().nullable(),
  venue: z.string().trim().min(1).max(150),
  address: optText(200),
  mapsUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("https://"), "Debe ser un enlace https")
    .optional()
    .nullable(),
  publicNotes: optText(1000),
  quotaOverride: money.optional().nullable(),
  chargeCompanions: z.boolean().default(true),
  calcBasePeople: z.coerce.number().int().min(1).max(10_000).default(26),
  isCurrent: z.boolean().optional(),
});
export type EventInput = z.infer<typeof eventSchema>;
export const updateEventSchema = eventSchema.partial();
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const closingSchema = z.object({
  closingNotes: optText(5000),
  closed: z.boolean(),
});
export type ClosingInput = z.infer<typeof closingSchema>;

// ─── Áreas y personas ────────────────────────────────────────────
export const areaSchema = z.object({
  name: z.string().trim().min(1).max(100),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type AreaInput = z.infer<typeof areaSchema>;

export const personSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  areaId: id.optional().nullable(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  phone: optText(40),
  active: z.boolean().default(true),
});
export type PersonInput = z.infer<typeof personSchema>;
export const updatePersonSchema = personSchema.partial();
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

// ─── Asistencia ──────────────────────────────────────────────────
export const attendanceStatusSchema = z.enum(["PENDING", "CONFIRMED", "DECLINED"]);
export type AttendanceStatusDTO = z.infer<typeof attendanceStatusSchema>;
export const attendanceStatusLabels: Record<AttendanceStatusDTO, string> = {
  PENDING: "Pendiente",
  CONFIRMED: "Confirmado",
  DECLINED: "No asiste",
};

export const attendanceSchema = z.object({
  personId: id,
  status: attendanceStatusSchema.default("PENDING"),
  companions: z.coerce.number().int().min(0).max(20).default(0),
  diet: optText(60),
  respondedAt: dateOnly.optional().nullable(),
  comment: optText(500),
  contributes: z.boolean().default(true),
  exemptReason: optText(200),
  attended: z.boolean().optional().nullable(),
});
export type AttendanceInput = z.infer<typeof attendanceSchema>;
export const updateAttendanceSchema = attendanceSchema.omit({ personId: true }).partial();
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;

export const dietOptions = [
  "Sin preferencia",
  "Común",
  "Vegetariana",
  "Vegana",
  "Sin TACC",
  "Sin cerdo",
  "Otra",
];

// ─── Tareas ──────────────────────────────────────────────────────
export const taskStatusSchema = z.enum(["TODO", "IN_PROGRESS", "DONE"]);
export type TaskStatusDTO = z.infer<typeof taskStatusSchema>;
export const taskStatusLabels: Record<TaskStatusDTO, string> = {
  TODO: "Por hacer",
  IN_PROGRESS: "En curso",
  DONE: "Hecho",
};

export const taskSchema = z.object({
  title: z.string().trim().min(1).max(150),
  slots: z.coerce.number().int().min(1).max(50).default(1),
  status: taskStatusSchema.default("TODO"),
  notes: optText(500),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
  personIds: z.array(id).max(50).default([]),
});
export type TaskInput = z.infer<typeof taskSchema>;
export const updateTaskSchema = taskSchema.partial();
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

// ─── Ítems de menú / compras ─────────────────────────────────────
export const menuMomentSchema = z.enum([
  "APPETIZER",
  "STARTER",
  "MAIN",
  "SIDES",
  "DRINKS",
  "DESSERT",
  "OTHER",
]);
export type MenuMomentDTO = z.infer<typeof menuMomentSchema>;
export const menuMomentLabels: Record<MenuMomentDTO, string> = {
  APPETIZER: "Picada",
  STARTER: "Entrada de parrilla",
  MAIN: "Plato principal",
  SIDES: "Acompañamientos",
  DRINKS: "Bebidas",
  DESSERT: "Postre y sobremesa",
  OTHER: "Insumos y logística",
};
export const menuMomentOrder: MenuMomentDTO[] = [
  "APPETIZER",
  "STARTER",
  "MAIN",
  "SIDES",
  "DRINKS",
  "DESSERT",
  "OTHER",
];

export const itemStatusSchema = z.enum(["PENDING", "IN_PROGRESS", "BOUGHT"]);
export type ItemStatusDTO = z.infer<typeof itemStatusSchema>;
export const itemStatusLabels: Record<ItemStatusDTO, string> = {
  PENDING: "Pendiente",
  IN_PROGRESS: "En curso",
  BOUGHT: "Comprado",
};

export const itemSchema = z.object({
  moment: menuMomentSchema,
  category: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(150),
  presentation: optText(80),
  quantity,
  unit: z.string().trim().min(1).max(20),
  unitPrice: money.optional().nullable(),
  purchasedQty: quantity.optional().nullable(),
  status: itemStatusSchema.default("PENDING"),
  responsibleId: id.optional().nullable(),
  inCalculator: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type ItemInput = z.infer<typeof itemSchema>;
export const updateItemSchema = itemSchema.partial();
export type UpdateItemInput = z.infer<typeof updateItemSchema>;

// ─── Gastos y pagos ──────────────────────────────────────────────
export const expenseSchema = z.object({
  date: dateOnly,
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(200),
  vendor: optText(120),
  amount: money.refine((v) => v > 0, "El monto debe ser mayor a 0"),
  /** Parte que se divide entre todos; vacío = todo el monto. */
  sharedAmount: money.optional().nullable(),
  method: optText(40),
  paidById: id.optional().nullable(),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;
export const updateExpenseSchema = expenseSchema.partial();
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;

export const paymentTypeSchema = z.enum(["QUOTA", "REIMBURSEMENT", "DONATION"]);
export type PaymentTypeDTO = z.infer<typeof paymentTypeSchema>;
export const paymentTypeLabels: Record<PaymentTypeDTO, string> = {
  QUOTA: "Pago de cuota",
  REIMBURSEMENT: "Reintegro",
  DONATION: "Donación en dinero",
};

export const paymentSchema = z.object({
  personId: id,
  type: paymentTypeSchema.default("QUOTA"),
  amount: money.refine((v) => v > 0, "El monto debe ser mayor a 0"),
  date: dateOnly,
  method: optText(40),
  notes: optText(300),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const expenseCategories = [
  "Carne",
  "Verdulería",
  "Bebidas",
  "Panificados",
  "Postre",
  "Carbón y leña",
  "Descartables",
  "Alquiler / lugar",
  "Otros",
];
export const paymentMethods = ["Efectivo", "Transferencia", "Débito", "Mercado Pago", "Otro"];
