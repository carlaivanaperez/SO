import {
  closingState,
  computeDivision,
  scaleItems,
  guideCheck,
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
