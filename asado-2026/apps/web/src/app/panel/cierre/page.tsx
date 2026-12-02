"use client";
import { useEffect, useState } from "react";
import { fmtMoney, paymentStateLabels } from "@asado/shared";
import { api } from "@/lib/api";
import { useLoad, usePanel } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { Bars, ErrorBox, Kpi, Loading, Tag } from "@/components/ui";

const STATE = {
  OPEN: { t: "Abierto", tone: "warn" },
  CLOSED: { t: "Cerrado", tone: "ok" },
  NO_DATA: { t: "Sin datos suficientes", tone: "mute" },
} as const;

export default function ClosingPage() {
  const { event, editor, reloadEvent } = usePanel();
  const ev = event?.id ?? "";
  const c = useLoad(() => (ev && editor ? api.closing(ev) : Promise.resolve(null)), [ev, editor]);
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setNotes(c.data?.closingNotes ?? ""), [c.data?.closingNotes]);

  if (!event) return <NoEvent />;
  if (!editor)
    return (
      <p className="alert alert-warn">
        El cierre muestra montos individuales y solo está disponible para Organización y
        Administración.
      </p>
    );
  if (c.error) return <ErrorBox error={c.error} />;
  if (!c.data) return <Loading />;
  const d = c.data;
  const t = d.division.totals;
  const debtors = d.division.rows.filter((r) => r.debt > 0);
  const toReimburse = d.division.rows.filter((r) => r.pendingReimbursement > 0);

  async function saveClosing(closed: boolean) {
    setMsg(null);
    try {
      await api.setClosing(ev, { closingNotes: notes, closed });
      await reloadEvent();
      c.reload();
      setMsg(closed ? "Evento marcado como cerrado." : "Observaciones guardadas.");
    } catch (e) {
      setMsg(e instanceof Error ? `⚠️ ${e.message}` : "Error");
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cierre del evento</h1>
          <p className="muted">
            Estado: <Tag tone={STATE[d.state].tone}>{STATE[d.state].t}</Tag>
            {d.closedAt && <> · cerrado el {new Date(d.closedAt).toLocaleDateString("es-AR")}</>}
          </p>
        </div>
        <button className="btn no-print" onClick={() => window.print()}>
          Imprimir
        </button>
      </div>

      <div className="kpis">
        <Kpi
          label="Confirmados"
          value={d.attendance.confirmed}
          sub={`${d.attendance.people} personas`}
        />
        <Kpi
          label="Asistieron"
          value={d.attendance.attended ?? "—"}
          sub={d.attendance.attended === null ? "sin cargar" : undefined}
        />
        <Kpi label="Presupuesto" value={fmtMoney(d.budget)} />
        <Kpi label="Gasto final" value={fmtMoney(d.expenses)} />
        <Kpi label="Cuota" value={fmtMoney(t.quotaPerUnit)} />
        <Kpi label="Recaudado" value={fmtMoney(t.collected)} />
        <Kpi label="Caja" value={fmtMoney(t.cash)} />
        <Kpi
          label="Balance"
          value={fmtMoney(t.balance, 2)}
          sub="caja + deudas − reintegros (≈ 0)"
        />
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>Deudores ({debtors.length})</h2>
          {debtors.length ? (
            <table className="table">
              <tbody>
                {debtors.map((r) => (
                  <tr key={r.personId}>
                    <td>{r.name}</td>
                    <td>
                      <Tag tone="crit">{paymentStateLabels[r.state]}</Tag>
                    </td>
                    <td className="num">{fmtMoney(r.debt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">Nadie debe. ✔️</p>
          )}
        </div>
        <div className="card">
          <h2>A reintegrar ({toReimburse.length})</h2>
          {toReimburse.length ? (
            <table className="table">
              <tbody>
                {toReimburse.map((r) => (
                  <tr key={r.personId}>
                    <td>{r.name}</td>
                    <td className="num">{fmtMoney(r.pendingReimbursement)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">No hay reintegros pendientes. ✔️</p>
          )}
        </div>
        <div className="card">
          <h2>Gasto por categoría</h2>
          <Bars
            rows={d.byCategory.map((x) => ({ label: x.category, value: x.amount }))}
            format={(n) => fmtMoney(n)}
          />
        </div>
        <div className="card">
          <h2>Observaciones automáticas</h2>
          <ul>
            {d.observations.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Observaciones de la organización</h2>
        <textarea
          className="input"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={5}
          aria-label="Observaciones del cierre"
        />
        {msg && <p className="alert alert-info">{msg}</p>}
        <div className="row no-print" style={{ marginTop: 10 }}>
          <button className="btn" onClick={() => saveClosing(!!d.closedAt)}>
            Guardar observaciones
          </button>
          {d.closedAt ? (
            <button className="btn" onClick={() => saveClosing(false)}>
              Reabrir evento
            </button>
          ) : (
            <button
              className="btn btn-primary"
              onClick={() => saveClosing(true)}
              disabled={d.state === "NO_DATA"}
            >
              Marcar como cerrado
            </button>
          )}
        </div>
      </div>
    </>
  );
}
