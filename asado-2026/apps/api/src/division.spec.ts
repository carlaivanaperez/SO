import {
  closingState,
  computeDivision,
  scaleItems,
  guideCheck,
  applyPlan,
  type DivisionPersonInput,
} from "@asado/shared";
import { LoginThrottle } from "./auth/throttle";

const person = (over: Partial<DivisionPersonInput>): DivisionPersonInput => ({
  personId: over.personId ?? "x",
  name: over.name ?? "X",
  area: null,
  contributes: true,
  units: 1,
  paid: 0,
  advances: 0,
  reimbursed: 0,
  ...over,
});

describe("computeDivision", () => {
  it("calcula la cuota = gastos / unidades, redondeada hacia arriba al peso", () => {
    const r = computeDivision(
      [person({ personId: "a" }), person({ personId: "b" }), person({ personId: "c" })],
      1000,
      null
    );
    expect(r.totals.quotaPerUnit).toBe(334);
    expect(r.totals.quotaSource).toBe("computed");
  });

  it("cuenta acompañantes como unidades extra", () => {
    const r = computeDivision(
      [person({ personId: "a", units: 2 }), person({ personId: "b" })],
      900,
      null
    );
    expect(r.totals.quotaPerUnit).toBe(300);
    expect(r.rows.find((x) => x.personId === "a")!.quota).toBe(600);
  });

  it("el adelanto en compras cubre la cuota y genera reintegro pendiente", () => {
    // a pagó el gasto entero (1000) de su bolsillo; b no pagó nada.
    const r = computeDivision(
      [person({ personId: "a", advances: 1000 }), person({ personId: "b" })],
      1000,
      null
    );
    const a = r.rows.find((x) => x.personId === "a")!;
    const b = r.rows.find((x) => x.personId === "b")!;
    expect(a.state).toBe("PAID");
    expect(a.pendingReimbursement).toBe(500);
    expect(b.state).toBe("UNPAID");
    expect(b.debt).toBe(500);
    // caja = recaudado − (gastos − adelantos) − reintegrados = 0 − 0 − 0
    expect(r.totals.cash).toBe(0);
    // balance = caja + deuda − reintegros pendientes = 0 + 500 − 500
    expect(r.totals.balance).toBe(0);
  });

  it("cierra en 0 cuando todos pagaron y se reintegró", () => {
    const r = computeDivision(
      [
        person({ personId: "a", advances: 1000, reimbursed: 500 }),
        person({ personId: "b", paid: 500 }),
      ],
      1000,
      null
    );
    expect(r.totals.pendingDebt).toBe(0);
    expect(r.totals.pendingReimbursements).toBe(0);
    expect(r.totals.balance).toBe(0);
    expect(closingState(r.totals)).toBe("CLOSED");
  });

  it("pago parcial y quien no aporta no tiene cuota", () => {
    const r = computeDivision(
      [
        person({ personId: "a", paid: 100 }),
        person({ personId: "b", contributes: false, units: 0 }),
      ],
      500,
      null
    );
    expect(r.rows[0]!.state).toBe("PARTIAL");
    expect(r.rows[1]!.state).toBe("NO_QUOTA");
    expect(r.rows[1]!.quota).toBe(0);
  });

  it("usa la cuota fija y avisa si no coincide con los gastos", () => {
    const r = computeDivision([person({ personId: "a" }), person({ personId: "b" })], 1000, 2000);
    expect(r.totals.quotaSource).toBe("fixed");
    expect(r.totals.quotaSum).toBe(4000);
    expect(r.warnings.length).toBe(1);
  });

  it("no tiene errores de punto flotante con centavos", () => {
    const r = computeDivision(
      [person({ personId: "a", paid: 0.1 }), person({ personId: "b", paid: 0.2 })],
      0.3,
      0.15
    );
    expect(r.totals.collected).toBe(0.3);
    expect(r.totals.balance).toBe(0);
  });

  it("sin gastos el cierre queda sin datos", () => {
    expect(closingState(computeDivision([], 0, null).totals)).toBe("NO_DATA");
  });
});

describe("calculadora", () => {
  const items = [
    {
      id: "1",
      name: "Asado",
      category: "Carne",
      moment: "MAIN",
      quantity: 13,
      unit: "kg",
      unitPrice: 10000,
    },
    {
      id: "2",
      name: "Postre",
      category: "Postre",
      moment: "DESSERT",
      quantity: 29,
      unit: "porción",
      unitPrice: null,
    },
  ];

  it("escala proporcionalmente y redondea unidades hacia arriba", () => {
    const lines = scaleItems(items, 26, 13);
    expect(lines[0]!.total).toBe(6.5);
    expect(lines[0]!.subtotal).toBe(65000);
    expect(lines[1]!.total).toBe(15); // 14,5 → 15 porciones
    expect(lines[1]!.subtotal).toBeNull();
  });

  it("valida la guía de carne (500 g/persona está en rango)", () => {
    const lines = scaleItems(items, 26, 26);
    expect(guideCheck([lines[0]!], "Carne").inRange).toBe(true);
    expect(Math.round(guideCheck([lines[0]!], "Carne").value)).toBe(500);
  });
});

describe("LoginThrottle", () => {
  it("bloquea tras 5 fallos y se libera con un login correcto", () => {
    const t = new LoginThrottle();
    for (let i = 0; i < 4; i++) t.fail("k", 1000);
    expect(t.isLocked("k", 1000)).toBe(false);
    t.fail("k", 1000);
    expect(t.isLocked("k", 1000)).toBe(true);
    expect(t.isLocked("k", 1000 + 11 * 60 * 1000)).toBe(false);
    t.success("k");
    expect(t.isLocked("k", 1000)).toBe(false);
  });
});

describe("liquidación asado 2026 (cuota fija, donación, adelantos, exceptuados)", () => {
  // 25 aportantes a $16.000, 4 exceptuados (donante + hijo, Marta, Cinthya).
  const others = Array.from({ length: 21 }, (_, i) => person({ personId: `o${i}` }));
  const exempt = (id: string, extra: Partial<DivisionPersonInput> = {}) =>
    person({ personId: id, contributes: false, attending: true, units: 0, ...extra });
  const base = (reimbDebra: number) =>
    computeDivision(
      [
        person({ personId: "debra", advances: 36070, reimbursed: reimbDebra }),
        person({ personId: "emma", advances: 30000 }),
        person({ personId: "pupi", advances: 9000 }),
        person({ personId: "mireya", advances: 6000 }),
        ...others,
        exempt("donante", {
          headcount: 2,
          donated: 50000,
          exemptReason: "Donó $50.000 (con su hijo)",
        }),
        exempt("marta", { exemptReason: "Donó los helados" }),
        exempt("cinthya", { exemptReason: "Donó ensalada y se retiró" }),
      ],
      461343.5,
      16000
    );
  const row = (r: ReturnType<typeof base>, id: string) => r.rows.find((x) => x.personId === id)!;

  it("calcula lo que debe o recibe cada uno", () => {
    const r = base(0);
    expect(row(r, "debra").pendingReimbursement).toBe(20070);
    expect(row(r, "emma").pendingReimbursement).toBe(14000);
    expect(row(r, "pupi").debt).toBe(7000);
    expect(row(r, "mireya").debt).toBe(10000);
    expect(row(r, "o0").debt).toBe(16000);
    expect(row(r, "marta").status).toBe("EXEMPT");
    expect(row(r, "donante").status).toBe("EXEMPT");
    expect(row(r, "debra").status).toBe("REIMB_PENDING");
    expect(row(r, "pupi").status).toBe("PENDING_PAYMENT");
  });

  it("totales: cuotas 400.000, a cobrar 353.000, sin cubrir 11.343,50", () => {
    const r = base(0);
    expect(r.totals.quotaPerUnit).toBe(16000);
    expect(r.totals.quotaSum).toBe(400000);
    expect(r.totals.donations).toBe(50000);
    expect(r.totals.advances).toBe(81070);
    expect(r.totals.pendingDebt).toBe(353000);
    expect(r.totals.pendingReimbursements).toBe(34070);
    expect(r.totals.shortfall).toBe(11343.5);
    expect(r.totals.exemptCount).toBe(3);
    expect(r.totals.diners).toBe(29);
    expect(r.totals.exemptPeople).toBe(4);
    expect(r.totals.units).toBe(25);
    expect(r.warnings.join(" ")).toContain("11.343,50");
  });

  it("con las dos transferencias a Debra (2.070 + 18.000) queda reintegro realizado", () => {
    const r = base(2070 + 18000);
    expect(row(r, "debra").pendingReimbursement).toBe(0);
    expect(row(r, "debra").status).toBe("REIMB_DONE");
    expect(r.totals.reimbursed).toBe(20070);
    expect(r.totals.pendingReimbursements).toBe(14000);
    expect(row(r, "emma").status).toBe("REIMB_PENDING");
    // La cuota no se recalcula por la diferencia.
    expect(r.totals.quotaPerUnit).toBe(16000);
    expect(r.totals.shortfall).toBe(11343.5);
  });
});

describe("applyPlan (importar liquidación)", () => {
  const mk = () => {
    const db = {
      event: { id: "ev", quotaOverride: null as number | null, chargeCompanions: true },
      people: [
        { id: "p1", firstName: "Debra", lastName: "Branchi" },
        { id: "p2", firstName: "Emmanuel Agustin", lastName: "Martinez" },
        { id: "p3", firstName: "Emmanuel Jose", lastName: "Garcia" },
      ],
      attendance: [{ id: "a1", personId: "p1", status: "CONFIRMED", contributes: true }],
      expenses: [] as Array<Record<string, unknown>>,
      payments: [] as Array<Record<string, unknown>>,
    };
    const client = {
      currentEvent: async () => db.event,
      updateEvent: async (_: string, d: object) => Object.assign(db.event, d),
      people: async () => db.people,
      attendance: async () => db.attendance,
      createAttendance: async (_: string, d: object) =>
        db.attendance.push({ id: "n", ...d } as never),
      updateAttendance: async (id: string, d: object) =>
        Object.assign(
          db.attendance.find((a) => a.id === id)!,
          d
        ),
      expenses: async () => db.expenses,
      createExpense: async (_: string, d: object) => db.expenses.push(d as never),
      payments: async () => db.payments,
      createPayment: async (_: string, d: object) => db.payments.push(d as never),
    };
    return { db, client: client as never };
  };
  const plan = {
    event: { quotaOverride: 16000 },
    attendance: [{ person: "Debra Branchi", status: "CONFIRMED" }],
    expenses: [
      {
        date: "2026-12-03",
        category: "Carne",
        description: "Asado",
        amount: 36070,
        paidBy: "Debra",
      },
    ],
    payments: [
      { person: "Debra", type: "REIMBURSEMENT", amount: 2070, date: "2026-12-04", notes: "1ª" },
      { person: "Debra", type: "REIMBURSEMENT", amount: 18000, date: "2026-12-04", notes: "2ª" },
    ],
  };

  it("carga una vez y al repetir no duplica", async () => {
    const { db, client } = mk();
    const first = await applyPlan(client, plan, { dryRun: false });
    expect(first.ok).toBe(true);
    expect(db.expenses).toHaveLength(1);
    expect(db.payments).toHaveLength(2);
    expect(db.event.quotaOverride).toBe(16000);
    const again = await applyPlan(client, plan, { dryRun: false });
    expect(again.steps).toHaveLength(0);
    expect(db.expenses).toHaveLength(1);
    expect(db.payments).toHaveLength(2);
  });

  it("si un nombre es ambiguo no escribe nada", async () => {
    const { db, client } = mk();
    const r = await applyPlan(
      client,
      { ...plan, payments: [{ person: "Emmanuel", amount: 1, date: "2026-12-04" }] },
      { dryRun: false }
    );
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toContain("ambiguo");
    expect(db.expenses).toHaveLength(0);
    expect(db.event.quotaOverride).toBeNull();
  });

  it("la simulación no escribe", async () => {
    const { db, client } = mk();
    const r = await applyPlan(client, plan, { dryRun: true });
    expect(r.steps.length).toBeGreaterThan(0);
    expect(db.expenses).toHaveLength(0);
  });
});

describe("gastos que absorbe la organización (sobras)", () => {
  it("se divide solo una parte; los reintegros individuales no cambian", () => {
    const others = Array.from({ length: 21 }, (_, i) => person({ personId: `o${i}` }));
    const r = computeDivision(
      [
        person({ personId: "debra", advances: 36070, reimbursed: 20070 }),
        person({ personId: "emma", advances: 30000, reimbursed: 14000 }),
        person({ personId: "pupi", advances: 9000, paid: 7000 }),
        person({ personId: "mireya", advances: 6000, paid: 10000 }),
        ...others,
        person({
          personId: "donante",
          contributes: false,
          attending: true,
          units: 0,
          donated: 50000,
        }),
      ],
      461343.5,
      16000,
      // Debra 15.000 de 36.070, Mireya 3.000 de 6.000, Emma 20.000 de 30.000
      461343.5 - 21070 - 3000 - 10000
    );
    expect(r.totals.sharedExpenses).toBe(427273.5);
    expect(r.totals.absorbed).toBe(34070);
    expect(r.totals.shortfall).toBe(-22726.5);
    expect(r.totals.quotaPerUnit).toBe(16000);
    expect(r.rows.find((x) => x.personId === "debra")!.status).toBe("REIMB_DONE");
    expect(r.rows.find((x) => x.personId === "emma")!.status).toBe("REIMB_DONE");
    expect(r.warnings.join(" ")).toContain("Neto que pone la organización: $11.343,50");
  });
});
