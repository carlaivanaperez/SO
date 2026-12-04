"use client";
import { useState } from "react";
import Link from "next/link";
import {
  expenseCategories,
  fmtMoney,
  paymentMethods,
  participantStatusLabels,
  paymentTypeLabels,
  type ExpenseDTO,
  type ParticipantStatus,
} from "@asado/shared";
import { api } from "@/lib/api";
import { confirmAndRun, useLoad, usePanel } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { FormModal, type FieldDef, type FormValues } from "@/components/FormModal";
import { Bars, downloadCsv, ErrorBox, Kpi, Loading, Tag, type Tone } from "@/components/ui";

const STATUS_TONE: Record<ParticipantStatus, Tone> = {
  PENDING_PAYMENT: "crit",
  PAID: "ok",
  EXEMPT: "mute",
  REIMB_PENDING: "warn",
  REIMB_DONE: "info",
  NOT_ATTENDING: "mute",
};
const PAY_TONE: Record<string, Tone> = { QUOTA: "ok", REIMBURSEMENT: "info", DONATION: "warn" };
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
  const [filter, setFilter] = useState<"" | ParticipantStatus | "PARTICIPANTS">("PARTICIPANTS");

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
      name: "sharedAmount",
      label: "Parte que se divide ($)",
      type: "number",
      step: "0.01",
      help: "Vacío = todo. El resto lo absorbe la organización (p. ej. sobras que se llevó).",
    },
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
    !filter ? true : filter === "PARTICIPANTS" ? r.status !== "NOT_ATTENDING" : r.status === filter
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Gastos y división</h1>
          <p className="muted">
            Gastos reales, pagos de cuota y quién debe o a quién hay que devolverle. Un gasto que
            alguien pagó de su bolsillo es un
            <b> adelanto</b>, no un pago de cuota. Una <b>donación en dinero</b> entra a la caja
            pero no cubre la cuota de nadie.
          </p>
        </div>
        <div className="row no-print">
          <Link className="btn" href="/panel/gastos/importar">
            Importar liquidación
          </Link>
          <button className="btn" onClick={() => setPayModal({})}>
            + Pago / reintegro / donación
          </button>
          <button className="btn btn-accent" onClick={() => setExpModal({})}>
            + Gasto
          </button>
        </div>
      </div>

      <ErrorBox error={division.error || expenses.error || payments.error} />
      {t && (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            <b>{t.diners}</b> comensales · <b>{t.units}</b> a liquidar · <b>{t.exemptPeople}</b>{" "}
            exceptuados · cuota {t.quotaSource === "fixed" ? "fija" : "calculada"} de{" "}
            <b>{fmtMoney(t.quotaPerUnit)}</b>
            {t.quotaSource === "fixed" ? " (definida en Evento, no se recalcula)" : ""}
          </p>
          <div className="kpis">
            <Kpi
              label="Gastos totales"
              value={fmtMoney(t.expenses, 2)}
              sub={`adelantos incluidos: ${fmtMoney(t.advances)}`}
            />
            {t.absorbed > 0 && (
              <Kpi
                label="Gastos a dividir"
                value={fmtMoney(t.sharedExpenses, 2)}
                sub={`la organización absorbe ${fmtMoney(t.absorbed, 2)}`}
              />
            )}
            <Kpi label="Donaciones" value={fmtMoney(t.donations)} />
            <Kpi
              label="Aportes previstos"
              value={fmtMoney(t.quotaSum)}
              sub={`${t.units} × ${fmtMoney(t.quotaPerUnit)}`}
            />
            <Kpi
              label="Aportes recibidos"
              value={fmtMoney(t.collected)}
              sub={
                t.collectedPct !== null
                  ? `${t.collectedPct}% de las cuotas cubierto (con adelantos)`
                  : undefined
              }
            />
            <Kpi
              label="Cobros pendientes"
              value={fmtMoney(t.pendingDebt)}
              sub={`${t.unpaidCount} sin pagar · ${t.partialCount} parcial`}
            />
            <Kpi label="Reintegros realizados" value={fmtMoney(t.reimbursed)} />
            <Kpi label="Reintegros pendientes" value={fmtMoney(t.pendingReimbursements)} />
            {t.absorbed > 0 ? (
              <Kpi
                label={t.absorbed + t.shortfall > 0 ? "Pone la organización" : "Sobrante final"}
                value={fmtMoney(Math.abs(t.absorbed + t.shortfall), 2)}
                sub={`absorbió ${fmtMoney(t.absorbed, 2)} ${t.shortfall <= 0 ? "−" : "+"} ${fmtMoney(Math.abs(t.shortfall), 2)} ${t.shortfall <= 0 ? "que sobra de las cuotas" : "sin cubrir"}`}
              />
            ) : (
              <Kpi
                label={t.shortfall >= 0 ? "Saldo final sin cubrir" : "Saldo final a favor"}
                value={fmtMoney(Math.abs(t.shortfall), 2)}
                sub="gastos − donaciones − cuotas"
              />
            )}
          </div>
        </>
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
              <option value="PARTICIPANTS">Comensales</option>
              <option value="">Todos (incluye quienes no van)</option>
              {(Object.keys(participantStatusLabels) as ParticipantStatus[]).map((k) => (
                <option key={k} value={k}>
                  {participantStatusLabels[k]}
                </option>
              ))}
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
                    "Donó",
                    "Debe abonar",
                    "Debe recibir",
                    "Estado",
                    "Motivo excepción",
                  ],
                  rows.map((r) => [
                    r.name,
                    r.area,
                    r.quota,
                    r.paid,
                    r.advances,
                    r.reimbursed,
                    r.donated,
                    r.debt,
                    r.pendingReimbursement,
                    participantStatusLabels[r.status],
                    r.exemptReason,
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
                      {r.headcount > 1 && <div className="small muted">{r.headcount} personas</div>}
                      {r.exemptReason && <div className="small muted">{r.exemptReason}</div>}
                      {r.donated > 0 && (
                        <div className="small muted">Donó {fmtMoney(r.donated)}</div>
                      )}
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
                          ? `recibe ${fmtMoney(r.pendingReimbursement)}`
                          : "—"}
                    </td>
                    <td>
                      <Tag tone={STATUS_TONE[r.status]}>{participantStatusLabels[r.status]}</Tag>
                      {r.state === "PARTIAL" && <div className="small muted">pago parcial</div>}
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
                    <td className="num">
                      {fmtMoney(e.amount, 2)}
                      {e.sharedAmount !== null && e.sharedAmount !== e.amount && (
                        <div className="small muted">se divide {fmtMoney(e.sharedAmount, 2)}</div>
                      )}
                    </td>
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
                      <Tag tone={PAY_TONE[p.type] ?? "info"}>{paymentTypeLabels[p.type]}</Tag>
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
