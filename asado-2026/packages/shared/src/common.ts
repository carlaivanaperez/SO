import { z } from "zod";

/** Fecha "YYYY-MM-DD" (sin hora). */
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD)");
/** Hora "HH:mm". */
export const timeHHmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida (HH:mm)");
/** Monto en pesos (admite string o número; se guarda como Decimal). */
export const money = z.coerce.number().min(0).max(1_000_000_000).multipleOf(0.01);
export const quantity = z.coerce.number().min(0).max(1_000_000);
export const optText = (max = 300) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
export const id = z.string().min(1).max(40);

/** Formateo es-AR. */
export const fmtMoney = (n: number | string | null | undefined, decimals = 0): string =>
  n === null || n === undefined || n === ""
    ? "—"
    : Number(n).toLocaleString("es-AR", {
        style: "currency",
        currency: "ARS",
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

export const fmtNum = (n: number | string | null | undefined, decimals = 0): string =>
  n === null || n === undefined || n === ""
    ? "—"
    : Number(n).toLocaleString("es-AR", { maximumFractionDigits: decimals });

export const fullName = (p: { firstName: string; lastName: string }): string =>
  `${p.lastName}, ${p.firstName}`;
