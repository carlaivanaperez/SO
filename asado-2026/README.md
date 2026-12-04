# Asado 2026 · Tecnología y Producción

App para organizar el asado de fin de año del departamento: asistentes, tareas,
menú, compras con calculadora, gastos, pagos, división de la plata y cierre.

Misma arquitectura que _El Almacén del Ferretero_ (FerreStock):

```
apps/
  api/   NestJS 10 — API REST con JWT + roles (Render)
  web/   Next.js 14 — página pública + panel (Vercel)
packages/
  db/      Prisma + PostgreSQL (Neon). Fuente de verdad del modelo de datos
  shared/  Esquemas Zod, tipos y cálculos puros (división, calculadora)
```

## Puesta en marcha

```bash
pnpm install
cp .env.example .env          # completar JWT_SECRET y SEED_ADMIN_PASSWORD
docker compose up -d db       # o usar Neon (ver .env.example)
pnpm db:migrate               # aplica las migraciones
pnpm db:seed                  # admin + evento (+ datos si hay seed-data.json)
pnpm dev                      # API :3001 · Web :3000
```

## Perfiles

| Perfil                     | Puede                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| Consulta (`VIEWER`)        | Ver resumen, asistentes, tareas, menú, compras y totales. **No** ve gastos ni pagos individuales |
| Organización (`ORGANIZER`) | Cargar y editar todo; ver gastos, pagos, división y cierre                                       |
| Administración (`ADMIN`)   | Lo anterior + gestionar usuarios                                                                 |

La página `/` es pública (fecha, lugar, menú, cuenta regresiva y cantidad de
confirmados). No muestra nombres ni montos. Todo lo demás exige login.

## Carga inicial de datos

`pnpm db:seed` es idempotente. Crea el usuario admin y el evento (03/12/2026,
22:30, Campito El Castillito). Si existe `packages/db/prisma/seed-data.json`,
carga desde ahí áreas, personas, asistencia, tareas, compras, gastos y pagos.
El formato está en `seed-data.example.json`. Ese archivo tiene datos personales,
así que está en `.gitignore`.

Para generarlo desde el Excel exportado de la base del DBA (`base_asado.xlsx`,
hojas `asado *`):

```bash
python3 -I tools/xlsx_to_seed.py base_asado.xlsx packages/db/prisma/seed-data.json
pnpm db:seed
```

El conversor mapea los momentos del menú (Picada, Entrada de parrilla, Plato
principal, Acompañamientos, Bebidas, Postre y sobremesa, Insumos y logística),
toma `modo_calculo` del producto (los `fijo` no escalan en la calculadora),
descarta emails mal formados y también actualiza los datos del evento (lugar,
hora de llegada, notas, personas base).

## Cómo se divide la plata

- **Cuota.** Es la cuota fija del evento, o _gastos ÷ personas que aportan_
  redondeado hacia arriba al peso. Si el evento cobra acompañantes, cada uno
  cuenta como una persona más.
- **Adelanto.** Es un gasto que alguien pagó de su bolsillo (campo "lo pagó" del
  gasto). Se le computa a favor y no es un pago de cuota.
- **Saldo** = pagado + adelantos − reintegrado − cuota. Negativo: debe.
  Positivo: hay que devolverle.
- **Donación en dinero.** Pago de tipo "Donación": entra a la caja pero no cubre
  la cuota de nadie. Quien dona y no paga cuota se marca como **exceptuado**
  (asistencia → "no aporta" + motivo).
- **Caja** = recaudado + donaciones − (gastos − adelantos) − reintegrados.
- **Parte que se divide.** Un gasto puede repartirse solo en parte (`sharedAmount`):
  el resto lo absorbe la organización (p. ej. sobras que se llevó). El adelanto de
  quien lo pagó no cambia.
- **Saldo final** = gastos a dividir − donaciones − cuotas. Con cuota calculada da ≈ 0
  (redondeo). Con **cuota fija** puede quedar una diferencia sin cubrir: se
  muestra y se avisa, pero **no** se recalcula la cuota ni se reparte sola.
- **Estado de cada comensal:** pendiente de pago, pagado, exceptuado, reintegro
  pendiente o reintegro realizado (`participantStatus` en `division.ts`).

### Cargar una liquidación sin duplicar

En el panel: **Gastos y división → Importar liquidación** (vista previa y después
confirmar). Desde la terminal, `tools/apply_plan.mjs` aplica el mismo plan JSON (asistencia y excepciones, cuota fija,
gastos con adelantos, pagos, reintegros y donaciones) contra la API. Es
idempotente y valida todos los nombres antes de escribir. `removeExpenses`
(descripción + monto) borra gastos cargados por error en una versión anterior. Formato en
`tools/plan.example.json`; el plan real tiene datos personales y va fuera del repo.

```bash
ASADO_API=https://asado-2026-api.onrender.com ASADO_EMAIL=admin@asado.local \
ASADO_PASSWORD=... node tools/apply_plan.mjs plan.json --dry-run
```

## Seguridad

- **Contraseñas:** se guardan con argon2. El login se bloquea 10 minutos tras 5
  fallos (por email + IP).
- **Sesión y rol:** cada request vuelve a leer el usuario en la base. Una baja o
  un cambio de rol aplica en el acto.
- **CORS:** está cerrado. Solo se aceptan los orígenes de `WEB_ORIGIN`.
- **Cabeceras:** la API devuelve `nosniff`, `DENY` y `no-store`.
- **Validación:** todo input pasa por Zod.
- **Auditoría:** se guarda en la tabla `audit_logs`, sin datos personales en el
  detalle.
- **Secretos:** van solo en `.env` o en el panel de Render/Vercel. La API no
  arranca en producción sin `JWT_SECRET`.

## Deploy

Se publica desde la rama `claude/asado-dashboard-2026-nq5t8v` del repo `SO`
(la app vive en la carpeta `asado-2026/`).

- **Neon:** las mismas cadenas que FerreStock, con `schema=asado` (tablas
  separadas).
- **Render:** New → Blueprint con este repo (`render.yaml`, `rootDir:
asado-2026`). Cargar `DATABASE_URL`, `DIRECT_URL`, `SEED_ADMIN_EMAIL`,
  `SEED_ADMIN_PASSWORD` y `WEB_ORIGIN`. Al arrancar aplica migraciones y corre
  el seed (crea admin y evento si faltan).
- **Vercel:** proyecto `asado-2026` (https://asado-2026.vercel.app). Root
  Directory `asado-2026/apps/web`, Production Branch = la rama de arriba.
  Variable `API_PUBLIC_URL` = URL de la API en Render (cambiarla requiere
  redeploy).
- **Datos iniciales en producción:** variable `SEED_DATA_JSON` en Render con el
  contenido de `seed-data.json` (una línea). El seed la aplica al arrancar solo
  si la base no tiene personas; después se puede borrar.

En producción: web https://asado-2026.vercel.app · API
https://asado-2026-api.onrender.com

## Verificación

- `pnpm typecheck`
- `pnpm test`: tests de división, calculadora y bloqueo de login.
- `pnpm build`
