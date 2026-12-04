#!/usr/bin/env node
// Aplica un "plan" (JSON) de datos del evento contra la API: asistencia y
// excepciones, cuota fija, gastos, pagos, reintegros y donaciones.
//
// Es IDEMPOTENTE: se puede correr varias veces sin duplicar nada.
//   - Asistencia: actualiza la fila de la persona (o la crea si no estaba).
//   - Gasto: se considera ya cargado si existe otro con la misma descripción y monto.
//   - Pago/reintegro/donación: ya cargado si coincide persona + tipo + monto + notas.
// Antes de escribir valida que TODOS los nombres del plan se resuelvan a una única
// persona; si alguno es ambiguo o no existe, no escribe nada.
//
// Uso:
//   ASADO_API=https://asado-2026-api.onrender.com \
//   ASADO_EMAIL=admin@asado.local ASADO_PASSWORD=... \
//   node tools/apply_plan.mjs plan.json [--dry-run]
// (o ASADO_TOKEN=<jwt> en lugar de email/clave).
//
// El plan tiene datos personales: guardalo fuera del repo. Formato en
// tools/plan.example.json.
import { readFileSync } from "node:fs";

const [file, ...flags] = process.argv.slice(2);
const dry = flags.includes("--dry-run");
if (!file) {
  console.error("Uso: node tools/apply_plan.mjs plan.json [--dry-run]");
  process.exit(1);
}
const plan = JSON.parse(readFileSync(file, "utf8"));
const API = (process.env.ASADO_API ?? "http://localhost:3001").replace(/\/$/, "");

let token = process.env.ASADO_TOKEN;
async function call(method, path, body) {
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

if (!token && process.env.ASADO_EMAIL) {
  const r = await call("POST", "/auth/login", {
    email: process.env.ASADO_EMAIL,
    password: process.env.ASADO_PASSWORD ?? "",
  });
  token = r.token;
}

const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const event = await call("GET", "/events/current");
if (!event) throw new Error("No hay evento actual");
const people = await call("GET", "/people");
const full = (p) => norm(`${p.firstName} ${p.lastName}`);

function resolve(name) {
  const q = norm(name);
  const exact = people.filter((p) => full(p) === q);
  if (exact.length === 1) return exact[0];
  const tokens = q.split(" ");
  const partial = people.filter((p) => tokens.every((t) => full(p).split(" ").includes(t)));
  if (partial.length === 1) return partial[0];
  throw new Error(
    partial.length
      ? `"${name}" es ambiguo: ${partial.map((p) => `${p.firstName} ${p.lastName}`).join(", ")}`
      : `"${name}" no coincide con ninguna persona`
  );
}

// ── 1. Validar todos los nombres antes de tocar nada ──
const names = new Set([
  ...(plan.attendance ?? []).map((a) => a.person),
  ...(plan.expenses ?? []).map((e) => e.paidBy).filter(Boolean),
  ...(plan.payments ?? []).map((p) => p.person),
]);
const ids = new Map();
const errors = [];
for (const n of names) {
  try {
    ids.set(n, resolve(n));
  } catch (e) {
    errors.push(e.message);
  }
}
if (errors.length) {
  console.error("✘ No se aplicó nada. Revisar nombres:\n  - " + errors.join("\n  - "));
  process.exit(2);
}
for (const [n, p] of ids) console.log(`  ${n} → ${p.firstName} ${p.lastName}`);

const log = (verb, what) => console.log(`${dry ? "[simulación] " : ""}${verb}: ${what}`);
const counts = { created: 0, updated: 0, skipped: 0 };

// ── 2. Evento (cuota fija, cobrar acompañantes) ──
if (plan.event && Object.keys(plan.event).length) {
  const diff = Object.fromEntries(
    Object.entries(plan.event).filter(([k, v]) => {
      const cur = event[k];
      return typeof v === "number" ? Number(cur) !== v : cur !== v;
    })
  );
  if (Object.keys(diff).length) {
    log("Evento", JSON.stringify(diff));
    if (!dry) await call("PATCH", `/events/${event.id}`, diff);
    counts.updated++;
  } else counts.skipped++;
}

// ── 3. Asistencia ──
const attendance = await call("GET", `/events/${event.id}/attendance`);
for (const a of plan.attendance ?? []) {
  const person = ids.get(a.person);
  const { person: _n, ...fields } = a;
  const cur = attendance.find((x) => x.personId === person.id);
  if (!cur) {
    log("Asistencia (alta)", `${a.person} ${JSON.stringify(fields)}`);
    if (!dry) await call("POST", `/events/${event.id}/attendance`, { personId: person.id, ...fields });
    counts.created++;
    continue;
  }
  const diff = Object.fromEntries(Object.entries(fields).filter(([k, v]) => cur[k] !== v));
  if (!Object.keys(diff).length) {
    counts.skipped++;
    continue;
  }
  log("Asistencia", `${a.person} ${JSON.stringify(diff)}`);
  if (!dry) await call("PATCH", `/attendance/${cur.id}`, diff);
  counts.updated++;
}

// ── 4. Gastos ──
const expenses = await call("GET", `/events/${event.id}/expenses`);
for (const e of plan.expenses ?? []) {
  const exists = expenses.some(
    (x) => norm(x.description) === norm(e.description) && Math.abs(x.amount - e.amount) < 0.005
  );
  if (exists) {
    counts.skipped++;
    continue;
  }
  const { paidBy, ...body } = e;
  if (paidBy) body.paidById = ids.get(paidBy).id;
  log("Gasto", `${e.description} $${e.amount}${paidBy ? ` (adelantó ${paidBy})` : ""}`);
  if (!dry) await call("POST", `/events/${event.id}/expenses`, body);
  counts.created++;
}

// ── 5. Pagos, reintegros y donaciones ──
const payments = await call("GET", `/events/${event.id}/payments`);
for (const p of plan.payments ?? []) {
  const person = ids.get(p.person);
  const type = p.type ?? "QUOTA";
  const exists = payments.some(
    (x) =>
      x.personId === person.id &&
      x.type === type &&
      Math.abs(x.amount - p.amount) < 0.005 &&
      norm(x.notes) === norm(p.notes)
  );
  if (exists) {
    counts.skipped++;
    continue;
  }
  const { person: _n, ...body } = p;
  log("Movimiento", `${type} ${p.person} $${p.amount}${p.notes ? ` (${p.notes})` : ""}`);
  if (!dry) await call("POST", `/events/${event.id}/payments`, { ...body, type, personId: person.id });
  counts.created++;
}

console.log(
  `${dry ? "Simulación" : "Listo"}: ${counts.created} alta(s), ${counts.updated} actualización(es), ${counts.skipped} sin cambios.`
);
