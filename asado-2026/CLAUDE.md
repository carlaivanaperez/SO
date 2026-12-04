# CLAUDE.md

Guía para asistentes de IA (y personas) que trabajen en este repo. Código e
identificadores en **inglés**; comentarios y UI en **español (es-AR)**.

## Qué es

App para organizar el asado de fin de año 2026 del Departamento de Tecnología y
Producción. Copia la arquitectura de FerreStock: pnpm workspaces + Turborepo,
NestJS (`apps/api`), Next.js 14 (`apps/web`), Prisma/Postgres (`packages/db`) y
Zod/tipos compartidos (`packages/shared`). Ver README para comandos y deploy.

## Reglas

- **Dependencias:** `web` → `shared`; `api` → `shared` + `db`. `web` nunca
  importa `@asado/db`.
- **Modelo:** `packages/db/prisma/schema.prisma` es la fuente de verdad. Si lo
  cambiás, corré `pnpm db:migrate --name <cambio>` y commiteá la migración.
- **Validación y tipos:** todo input se valida con esquemas Zod de
  `@asado/shared` (`ZodValidationPipe`). Los tipos de respuesta viven en
  `shared/src/views.ts`.
- **Plata:** Decimal en la base. Los cálculos de división van en
  `shared/src/division.ts`, en centavos enteros y con tests en
  `apps/api/src/division.spec.ts`. Pagos: `QUOTA`, `REIMBURSEMENT` y `DONATION`
  (entra a caja, no cubre cuota). Exceptuados: `Attendance.contributes=false` +
  `exemptReason`. Con cuota fija **nunca** recalcular ni repartir la diferencia
  sin que lo pida el usuario: solo mostrarla (`totals.shortfall`). `Expense.sharedAmount`
  = parte que se divide (null = todo); la diferencia es `totals.absorbed`.
- **Permisos:** `@Authed()` = cualquier usuario logueado. `@Editor()` =
  ADMIN/ORGANIZER. Montos individuales (gastos, pagos, división, cierre) **solo**
  con `@Editor()`. `/summary` es agregado y lo ve Consulta.
- **Página pública:** `/api/public/event` nunca devuelve nombres de personas ni
  montos.
- **Secretos:** nunca se commitean. `seed-data.json` (datos personales) está en
  `.gitignore`.
- **Datos iniciales:** `tools/xlsx_to_seed.py` convierte el Excel del DBA a
  `seed-data.json` (ver README). Momentos del menú: `APPETIZER` (Picada),
  `STARTER`, `MAIN`, `SIDES`, `DRINKS`, `DESSERT`, `OTHER`.
- **Antes de commitear:** `pnpm typecheck && pnpm test`.

## Mantener este archivo

Si cambiás arquitectura, comandos, modelo o permisos, actualizá este archivo y
el README en el mismo cambio.
