import { NotFoundException } from "@nestjs/common";

type DecimalLike = { toString(): string } | number | string | null | undefined;

/** Decimal de Prisma → number (las vistas trabajan en pesos con 2 decimales). */
export const num = (v: DecimalLike): number =>
  v === null || v === undefined ? 0 : Number(v.toString());
export const numOrNull = (v: DecimalLike): number | null =>
  v === null || v === undefined ? null : Number(v.toString());

/** Date (@db.Date) → "YYYY-MM-DD". */
export const ymd = (d: Date | null | undefined): string | null =>
  d ? d.toISOString().slice(0, 10) : null;
/** "YYYY-MM-DD" → Date a medianoche UTC (para columnas @db.Date). */
export const toDate = (s: string): Date => new Date(`${s}T00:00:00.000Z`);
export const toDateOrNull = (s: string | null | undefined): Date | null | undefined =>
  s === undefined ? undefined : s === null ? null : toDate(s);

export function found<T>(v: T | null, what = "Registro"): T {
  if (!v) throw new NotFoundException(`${what} no encontrado`);
  return v;
}

export const personName = (p: { firstName: string; lastName: string }) =>
  `${p.lastName}, ${p.firstName}`;
