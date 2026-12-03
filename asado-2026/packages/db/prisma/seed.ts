// Carga inicial. Ejecutar con: pnpm db:seed   (idempotente: se puede correr varias veces)
//
// 1. Crea el usuario administrador (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD del .env;
//    si no hay contraseña, genera una aleatoria y la muestra UNA vez).
// 2. Crea el evento "Asado de fin de año 2026" si no existe.
// 3. Si existe prisma/seed-data.json, carga áreas, personas, asistencia, tareas,
//    ítems, gastos y pagos desde ahí (formato: ver seed-data.example.json).
//    Ese archivo tiene datos personales: está en .gitignore y no se commitea.
import { config } from "dotenv";
import { existsSync, readFileSync } from "fs";
import { randomBytes } from "crypto";
import { resolve } from "path";
import {
  PrismaClient,
  type MenuMoment,
  type AttendanceStatus,
  type TaskStatus,
  type ItemStatus,
  type PaymentType,
} from "@prisma/client";
import * as argon2 from "argon2";

config({ path: resolve(process.cwd(), "../../.env") });

const prisma = new PrismaClient();
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

type SeedData = {
  event?: {
    name?: string;
    date?: string;
    dinnerTime?: string;
    arrivalTime?: string | null;
    venue?: string;
    address?: string | null;
    publicNotes?: string | null;
    calcBasePeople?: number;
  };
  areas?: string[];
  people?: {
    key: string;
    firstName: string;
    lastName: string;
    area?: string;
    email?: string;
    phone?: string;
    active?: boolean;
  }[];
  attendance?: {
    person: string;
    status?: AttendanceStatus;
    companions?: number;
    diet?: string;
    respondedAt?: string;
    comment?: string;
    contributes?: boolean;
  }[];
  tasks?: {
    title: string;
    slots?: number;
    status?: TaskStatus;
    notes?: string;
    people?: string[];
  }[];
  items?: {
    moment: MenuMoment;
    category: string;
    name: string;
    presentation?: string;
    quantity: number;
    unit: string;
    unitPrice?: number;
    status?: ItemStatus;
    responsible?: string;
    inCalculator?: boolean;
  }[];
  expenses?: {
    date: string;
    category: string;
    description: string;
    vendor?: string;
    amount: number;
    method?: string;
    paidBy?: string;
  }[];
  payments?: {
    person: string;
    type?: PaymentType;
    amount: number;
    date: string;
    method?: string;
    notes?: string;
  }[];
};

async function main() {
  // ── Admin ──
  const email = (process.env.SEED_ADMIN_EMAIL || "admin@asado.local").toLowerCase();
  if (!(await prisma.user.findUnique({ where: { email } }))) {
    let password = process.env.SEED_ADMIN_PASSWORD;
    let generated = false;
    if (!password) {
      password = randomBytes(12).toString("base64url");
      generated = true;
    }
    await prisma.user.create({
      data: {
        email,
        name: process.env.SEED_ADMIN_NAME || "Administración",
        role: "ADMIN",
        passwordHash: await argon2.hash(password),
      },
    });
    console.log(`✔ Usuario administrador creado: ${email}`);
    if (generated)
      console.log(`  Contraseña generada (guardala, no se vuelve a mostrar): ${password}`);
  }

  // ── Evento ──
  let event = await prisma.event.findFirst({ where: { isCurrent: true } });
  if (!event) {
    event = await prisma.event.create({
      data: {
        name: "Asado de fin de año 2026",
        date: d("2026-12-03"),
        dinnerTime: "22:30",
        venue: "Campito El Castillito",
        publicNotes: "Departamento de Tecnología y Producción.",
        calcBasePeople: 26,
        isCurrent: true,
      },
    });
    console.log(
      "✔ Evento creado: Asado de fin de año 2026 (03/12/2026, 22:30, Campito El Castillito)"
    );
  }

  // ── Datos del archivo ──
  // En producción no hay archivo (datos personales fuera de git): se puede pasar
  // el mismo JSON en la variable SEED_DATA_JSON. Solo se aplica si la base todavía
  // no tiene personas, así dejarla cargada no pisa lo editado desde el panel.
  const file = resolve(__dirname, "seed-data.json");
  let raw: string | undefined;
  if (existsSync(file)) {
    raw = readFileSync(file, "utf8");
  } else if (process.env.SEED_DATA_JSON?.trim()) {
    if ((await prisma.person.count()) > 0) {
      console.log("ℹ SEED_DATA_JSON ignorada: la base ya tiene personas. Podés borrar la variable.");
      return;
    }
    raw = process.env.SEED_DATA_JSON;
  }
  if (!raw) {
    console.log("ℹ Sin seed-data.json ni SEED_DATA_JSON: solo se cargaron el usuario y el evento.");
    return;
  }
  const data = JSON.parse(raw) as SeedData;
  const eventId = event.id;

  if (data.event) {
    const { date, ...rest } = data.event;
    await prisma.event.update({
      where: { id: eventId },
      data: { ...rest, ...(date ? { date: d(date) } : {}) },
    });
  }

  await prisma.$transaction(
    async (tx) => {
      const areaIds = new Map<string, string>();
      for (const [i, name] of (data.areas ?? []).entries()) {
        const a = await tx.area.upsert({
          where: { name },
          update: { sortOrder: i },
          create: { name, sortOrder: i },
        });
        areaIds.set(name, a.id);
      }
      const areaId = async (name?: string) => {
        if (!name) return null;
        if (!areaIds.has(name)) {
          const a = await tx.area.upsert({ where: { name }, update: {}, create: { name } });
          areaIds.set(name, a.id);
        }
        return areaIds.get(name)!;
      };

      // Personas: se identifican por "key" (clave libre del archivo, p. ej. legajo).
      const personIds = new Map<string, string>();
      for (const p of data.people ?? []) {
        const existing = await tx.person.findFirst({
          where: { firstName: p.firstName, lastName: p.lastName },
        });
        const fields = {
          firstName: p.firstName,
          lastName: p.lastName,
          areaId: await areaId(p.area),
          email: p.email?.toLowerCase() ?? null,
          phone: p.phone ?? null,
          active: p.active ?? true,
        };
        const row = existing
          ? await tx.person.update({ where: { id: existing.id }, data: fields })
          : await tx.person.create({ data: fields });
        personIds.set(p.key, row.id);
      }
      const pid = (key: string) => {
        const v = personIds.get(key);
        if (!v) throw new Error(`seed-data.json: persona "${key}" no está en "people"`);
        return v;
      };

      for (const a of data.attendance ?? []) {
        const personId = pid(a.person);
        const fields = {
          status: a.status ?? "PENDING",
          companions: a.companions ?? 0,
          diet: a.diet ?? null,
          respondedAt: a.respondedAt ? d(a.respondedAt) : null,
          comment: a.comment ?? null,
          contributes: a.contributes ?? true,
        };
        await tx.attendance.upsert({
          where: { eventId_personId: { eventId, personId } },
          update: fields,
          create: { eventId, personId, ...fields },
        });
      }

      // Tareas, ítems, gastos y pagos: se reemplazan completos para el evento
      // (así correr el seed dos veces no duplica nada).
      if (data.tasks) {
        await tx.task.deleteMany({ where: { eventId } });
        for (const [i, t] of data.tasks.entries()) {
          await tx.task.create({
            data: {
              eventId,
              title: t.title,
              slots: t.slots ?? 1,
              status: t.status ?? "TODO",
              notes: t.notes ?? null,
              sortOrder: i,
              assignments: { create: (t.people ?? []).map((k) => ({ personId: pid(k) })) },
            },
          });
        }
      }
      if (data.items) {
        await tx.item.deleteMany({ where: { eventId } });
        for (const [i, it] of data.items.entries()) {
          await tx.item.create({
            data: {
              eventId,
              moment: it.moment,
              category: it.category,
              name: it.name,
              presentation: it.presentation ?? null,
              quantity: it.quantity,
              unit: it.unit,
              unitPrice: it.unitPrice ?? null,
              status: it.status ?? "PENDING",
              responsibleId: it.responsible ? pid(it.responsible) : null,
              inCalculator: it.inCalculator ?? true,
              sortOrder: i,
            },
          });
        }
      }
      if (data.expenses) {
        await tx.expense.deleteMany({ where: { eventId } });
        for (const e of data.expenses) {
          await tx.expense.create({
            data: {
              eventId,
              date: d(e.date),
              category: e.category,
              description: e.description,
              vendor: e.vendor ?? null,
              amount: e.amount,
              method: e.method ?? null,
              paidById: e.paidBy ? pid(e.paidBy) : null,
            },
          });
        }
      }
      if (data.payments) {
        await tx.payment.deleteMany({ where: { eventId } });
        for (const p of data.payments) {
          await tx.payment.create({
            data: {
              eventId,
              personId: pid(p.person),
              type: p.type ?? "QUOTA",
              amount: p.amount,
              date: d(p.date),
              method: p.method ?? null,
              notes: p.notes ?? null,
            },
          });
        }
      }
    },
    { timeout: 60_000 }
  );

  const counts = await Promise.all([
    prisma.person.count(),
    prisma.attendance.count({ where: { eventId } }),
    prisma.task.count({ where: { eventId } }),
    prisma.item.count({ where: { eventId } }),
    prisma.expense.count({ where: { eventId } }),
    prisma.payment.count({ where: { eventId } }),
  ]);
  console.log(
    `✔ seed-data.json cargado: ${counts[0]} personas, ${counts[1]} en la lista, ${counts[2]} tareas, ` +
      `${counts[3]} ítems, ${counts[4]} gastos, ${counts[5]} pagos.`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
