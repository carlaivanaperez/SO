#!/usr/bin/env node
// Aplica un plan JSON contra la API (misma lógica que Gastos → Importar del panel:
// packages/shared/src/plan.ts). Idempotente: se puede correr varias veces.
//
// Uso (compilar shared antes: pnpm --filter @asado/shared build):
//   ASADO_API=https://asado-2026-api.onrender.com \
//   ASADO_EMAIL=admin@asado.local ASADO_PASSWORD=... \
//   node tools/apply_plan.mjs plan.json [--dry-run]
// (o ASADO_TOKEN=<jwt> en lugar de email/clave). Formato: tools/plan.example.json.
// El plan real tiene datos personales: guardalo fuera del repo.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { applyPlan } = require("../packages/shared/dist/index.js");

const [file, ...flags] = process.argv.slice(2);
const dryRun = flags.includes("--dry-run");
if (!file) {
  console.error("Uso: node tools/apply_plan.mjs plan.json [--dry-run]");
  process.exit(1);
}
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
  token = (
    await call("POST", "/auth/login", {
      email: process.env.ASADO_EMAIL,
      password: process.env.ASADO_PASSWORD ?? "",
    })
  ).token;
}

const client = {
  currentEvent: () => call("GET", "/events/current"),
  updateEvent: (id, d) => call("PATCH", `/events/${id}`, d),
  people: () => call("GET", "/people"),
  attendance: (ev) => call("GET", `/events/${ev}/attendance`),
  createAttendance: (ev, d) => call("POST", `/events/${ev}/attendance`, d),
  updateAttendance: (id, d) => call("PATCH", `/attendance/${id}`, d),
  expenses: (ev) => call("GET", `/events/${ev}/expenses`),
  createExpense: (ev, d) => call("POST", `/events/${ev}/expenses`, d),
  updateExpense: (id, d) => call("PATCH", `/expenses/${id}`, d),
  deleteExpense: (id) => call("DELETE", `/expenses/${id}`),
  payments: (ev) => call("GET", `/events/${ev}/payments`),
  createPayment: (ev, d) => call("POST", `/events/${ev}/payments`, d),
};

const r = await applyPlan(client, JSON.parse(readFileSync(file, "utf8")), { dryRun });
for (const m of r.matches) console.log(`  ${m.name} → ${m.person}`);
if (!r.ok) {
  console.error("✘ No se aplicó nada:\n  - " + r.errors.join("\n  - "));
  process.exit(2);
}
for (const s of r.steps) console.log(`${dryRun ? "[simulación] " : ""}${s.text}`);
console.log(
  `${dryRun ? "Simulación" : "Listo"}: ${r.steps.length} cambio(s), ${r.unchanged} ya estaban cargados.`
);
