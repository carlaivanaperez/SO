"use client";
import { useState } from "react";
import {
  expenseCategories,
  fmtMoney,
  paymentMethods,
  paymentStateLabels,
  paymentTypeLabels,
  type ExpenseDTO,
  type PaymentState,
} from "@asado/shared";
import { api } from "@/lib/api";
import { confirmAndRun, useLoad, usePanel } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { FormModal, type FieldDef, type FormValues } from "@/components/FormModal";
import { Bars, downloadCsv, ErrorBox, Kpi, Loading, Tag, type Tone } from "@/components/ui";

const STATE_TONE: Record<PaymentState, Tone> = {
  PAID: "ok",
  PARTIAL: "warn",
  UNPAID: "crit",
  NO_QUOTA: "mute",
};
const today = () => new Date().toISOString().slice(0, 10);

export default function MoneyPage() {
  const { event, editor } = usePanel();
  const ev = event?.id ?? "";
  const expenses = useLoad(
    () => (ev && editor ? api.expenses(ev) : Promise.resolve([])),
    [ev, editor]
  );
  const payments = useLoad(
    () => (ev && editor ? api.payments(ev) : Promise.resolve([])),
    [ev, editor]
  );
  const division = useLoad(
    () => (ev && editor ? api.division(ev) : Promise.resolve(null)),
    [ev, editor]
  );
  const people = useLoad(() => (editor ? api.people() : Promise.resolve([])), [editor]);
  const [expModal, setExpModal] = useState<{ row?: ExpenseDTO } | null>(null);
  const [payModal, setPayModal] = useState<{
    personId?: string;
    type?: string;
    amount?: number;
  } | null>(null);
  const [filter, setFilter] = useState<"" | PaymentState | "REIMB">("");

  if (!event) return <NoEvent />;
  if (!editor)
    return (
      <p className="alert alert-warn">
        Esta sección muestra montos individuales y solo está disponible para Organización y
        Administración.
      </p>
    );

  const reloadAll = () => {
    expenses.reload();
    payments.reload();
    division.reload();
  };
  const personOptions = (people.data ?? []).map((p) => ({
    value: p.id,
    label: `${p.lastName}, ${p.firstName}`,
  }));

  const expFields: FieldDef[] = [
    { name: "date", label: "Fecha", type: "date", required: true },
    {
      name: "category",
      label: "Categoría",
      type: "select",
      required: true,
      options: expenseCategories.map((c) => ({ value: c, label: c })),
    },
    { name: "description", label: "Descripción", required: true, full: true },
    { name: "vendor", label: "Proveedor" },
    { name: "amount", label: "Monto ($)", type: "number", step: "0.01", required: true },
    {
      name: "method",
      label: "Medio de pago",
      type: "select",
      options: paymentMethods.map((m) => ({ value: m, label: m })),
    },
    {
      name: "paidById",
      label: "Lo pagó de su bolsillo",
      type: "select",
      options: personOptions,
      help: "Si lo pagó una persona, cuenta como adelanto a su favor.",
    },
  ];
  const payFields: FieldDef[] = [
    { name: "personId", label: "Persona", type: "select", required: true, options: personOptions },
    {
      name: "type",
      label: "Tipo",
      type: "select",
      required: true,
      options: Object.entries(paymentTypeLabels).map(([value, label]) => ({ value, label })),
    },
    { name: "amount", label: "Monto ($)", type: "number", step: "0.01", required: true },
    { name: "date", label: "Fecha", type: "date", required: true },
    {
      name: "method",
      label: "Medio",
      type: "select",
      options: paymentMethods.map((m) => ({ value: m, label: m })),
    },
    { name: "notes", label: "Notas", full: true },
  ];

  const d = division.data;
  const t = d?.totals;
  const exp = expenses.data ?? [];
  const byCat = Object.entries(
    exp.reduce<Record<string, number>>(
      (acc, e) => ((acc[e.category] = (acc[e.category] ?? 0) + e.amount), acc),
      {}
    )
  )
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  const rows = (d?.rows ?? []).filter((r) =>
    !filter ? true : filter === "REIMB" ? r.pendingReimbursement > 0 : r.state === filter
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Gastos y división</h1>
          <p className="muted">
            Gastos reales, pagos de cuota y quién debe o a quién hay que devolverle. Un gasto que
            alguien pagó de su bolsillo es un
            <b> adelanto</b>, no un pago de cuota.
          </p>
        </div>
        <div className="row no-print">
          <button className="btn" onClick={() => setPayModal({})}>
            + Pago / reintegro
          </button>
          <button className="btn btn-accent" onClick={() => setExpModal({})}>
            + Gasto
          </button>
        </div>
      </div>

      <ErrorBox error={division.error || expenses.error || payments.error} />
      {t && (
        <div className="kpis">
          <Kpi label="Gastos" value={fmtMoney(t.expenses)} />
          <Kpi
            label="Cuota"
            value={fmtMoney(t.quotaPerUnit)}
            sub={
              t.quotaSource === "fixed"
                ? "fija (definida en Evento)"
                : `calculada: gastos / ${t.units} personas`
            }
          />
          <Kpi
            label="Recaudado"
            value={fmtMoney(t.collected)}
            sub={t.collectedPct !== null ? `${t.collectedPct}% de las cuotas` : undefined}
          />
          <Kpi label="Adelantos" value={fmtMoney(t.advances)} />
          <Kpi
            label="Deuda pendiente"
            value={fmtMoney(t.pendingDebt)}
            sub={`${t.unpaidCount} no pagaron · ${t.partialCount} parcial`}
          />
          <Kpi label="A reintegrar" value={fmtMoney(t.pendingReimbursements)} />
          <Kpi
            label="Caja"
            value={fmtMoney(t.cash)}
            sub={`Balance de control: ${fmtMoney(t.balance, 2)}`}
          />
        </div>
      )}
      {d?.warnings.map((w) => (
        <p key={w} className="alert alert-warn">
          ⚠️ {w}
        </p>
      ))}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <h2>División por persona</h2>
          <div className="row no-print">
            <select
              className="input"
              style={{ width: "auto" }}
              value={filter}
              onChange={(e) => setFilter(e.target.value as never)}
              aria-label="Filtrar estado"
            >
              <option value="">Todos</option>
              <option value="UNPAID">No pagó</option>
              <option value="PARTIAL">Pago parcial</option>
              <option value="PAID">Pagó</option>
              <option value="REIMB">Con reintegro pendiente</option>
            </select>
            <button
              className="btn btn-sm"
              onClick={() =>
                downloadCsv(
                  "division",
                  [
                    "Persona",
                    "Área",
                    "Cuota",
                    "Pagado",
                    "Adelantos",
                    "Reintegrado",
                    "Saldo",
                    "Estado",
                  ],
                  rows.map((r) => [
                    r.name,
                    r.area,
                    r.quota,
                    r.paid,
                    r.advances,
                    r.reimbursed,
                    r.balance,
                    paymentStateLabels[r.state],
                  ])
                )
              }
            >
              CSV
            </button>
          </div>
        </div>
        {!d ? (
          <Loading />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Persona</th>
                  <th className="num">Cuota</th>
                  <th className="num">Pagado</th>
                  <th className="num">Adelantos</th>
                  <th className="num">Reintegrado</th>
                  <th className="num">Saldo</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.personId}>
                    <td>
                      <b>{r.name}</b>
                      {r.units > 1 && <div className="small muted">{r.units} personas</div>}
                    </td>
                    <td className="num">{fmtMoney(r.quota)}</td>
                    <td className="num">{fmtMoney(r.paid)}</td>
                    <td className="num">{r.advances ? fmtMoney(r.advances) : "—"}</td>
                    <td className="num">{r.reimbursed ? fmtMoney(r.reimbursed) : "—"}</td>
                    <td
                      className="num"
                      style={{
                        color: r.debt
                          ? "var(--crit)"
                          : r.pendingReimbursement
                            ? "var(--info)"
                            : undefined,
                      }}
                    >
                      {r.debt
                        ? `debe ${fmtMoney(r.debt)}`
                        : r.pendingReimbursement
                          ? `a favor ${fmtMoney(r.pendingReimbursement)}`
                          : "—"}
                    </td>
                    <td>
                      <Tag tone={STATE_TONE[r.state]}>{paymentStateLabels[r.state]}</Tag>
                    </td>
                    <td className="actions no-print">
                      {r.debt > 0 && (
                        <button
                          className="btn btn-sm"
                          onClick={() =>
                            setPayModal({ personId: r.personId, type: "QUOTA", amount: r.debt })
                          }
                        >
                          Registrar pago
                        </button>
                      )}
                      {r.pendingReimbursement > 0 && (
                        <button
                          className="btn btn-sm"
                          onClick={() =>
                            setPayModal({
                              personId: r.personId,
                              type: "REIMBURSEMENT",
                              amount: r.pendingReimbursement,
                            })
                          }
                        >
                          Reintegrar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head">
            <h2>Gastos</h2>
            <span className="muted small">{exp.length} registro(s)</span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Detalle</th>
                  <th className="num">Monto</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {exp.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap">{e.date.split("-").reverse().join("/")}</td>
                    <td>
                      <b>{e.description}</b>
                      <div className="small muted">
                        {[e.category, e.vendor, e.method, e.paidBy ? `adelantó ${e.paidBy}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </td>
                    <td className="num">{fmtMoney(e.amount)}</td>
                    <td className="actions">
                      <button className="btn btn-sm" onClick={() => setExpModal({ row: e })}>
                        Editar
                      </button>{" "}
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          confirmAndRun(
                            `¿Borrar el gasto "${e.description}"?`,
                            () => api.deleteExpense(e.id),
                            reloadAll
                          )
                        }
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: 16 }}>Por categoría</h3>
          <Bars rows={byCat} format={(n) => fmtMoney(n)} />
        </div>

        <div className="card">
          <div className="card-head">
            <h2>Pagos y reintegros</h2>
            <span className="muted small">{payments.data?.length ?? 0} registro(s)</span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Persona</th>
                  <th>Tipo</th>
                  <th className="num">Monto</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(payments.data ?? []).map((p) => (
                  <tr key={p.id}>
                    <td className="nowrap">{p.date.split("-").reverse().join("/")}</td>
                    <td>
                      {p.person}
                      {p.notes && <div className="small muted">{p.notes}</div>}
                    </td>
                    <td>
                      <Tag tone={p.type === "QUOTA" ? "ok" : "info"}>
                        {paymentTypeLabels[p.type]}
                      </Tag>
                      {p.method && <div className="small muted">{p.method}</div>}
                    </td>
                    <td className="num">{fmtMoney(p.amount)}</td>
                    <td className="actions">
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          confirmAndRun(
                            "¿Borrar este movimiento?",
                            () => api.deletePayment(p.id),
                            reloadAll
                          )
                        }
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {expModal && (
        <FormModal
          title={expModal.row ? "Editar gasto" : "Nuevo gasto"}
          fields={expFields}
          initial={
            expModal.row
              ? { ...expModal.row }
              : { date: today(), category: expenseCategories[0], method: "Efectivo" }
          }
          onSubmit={async (v: FormValues) => {
            if (expModal.row) await api.updateExpense(expModal.row.id, v);
            else await api.createExpense(ev, v as never);
            reloadAll();
          }}
          onClose={() => setExpModal(null)}
        />
      )}
      {payModal && (
        <FormModal
          title="Registrar pago o reintegro"
          fields={payFields}
          initial={{
            personId: payModal.personId ?? personOptions[0]?.value ?? "",
            type: payModal.type ?? "QUOTA",
            amount: payModal.amount ?? "",
            date: today(),
            method: "Efectivo",
          }}
          onSubmit={async (v: FormValues) => {
            await api.createPayment(ev, v as never);
            reloadAll();
          }}
          onClose={() => setPayModal(null)}
        />
      )}
    </>
  );
}
