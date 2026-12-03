"use client";
import Link from "next/link";
import { fmtMoney } from "@asado/shared";
import { api } from "@/lib/api";
import { usePanel, useLoad } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { Countdown } from "@/components/Countdown";
import { Bars, ErrorBox, Kpi, Loading, Progress, SegBar } from "@/components/ui";

const ALERT_ICON = { info: "ℹ️", warning: "⚠️", critical: "⛔" } as const;

export default function SummaryPage() {
  const { event, editor } = usePanel();
  const { data: s, error } = useLoad(
    () => (event ? api.summary(event.id) : Promise.resolve(null)),
    [event?.id]
  );
  if (!event) return <NoEvent />;
  if (error) return <ErrorBox error={error} />;
  if (!s) return <Loading />;

  const a = s.attendance;
  const t = s.tasks;
  const daysLeft = Math.floor(
    (new Date(`${event.date}T${event.dinnerTime}:00-03:00`).getTime() - Date.now()) / 86_400_000
  );
  const respondedPct = a.invited ? ((a.confirmed + a.declined) / a.invited) * 100 : 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{event.name}</h1>
          <p className="muted">
            {new Date(`${event.date}T12:00:00-03:00`).toLocaleDateString("es-AR", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}{" "}
            · {event.dinnerTime} h · {event.venue}
          </p>
          {!event.closedAt && daysLeft >= -1 && (
            <Countdown date={event.date} time={event.dinnerTime} className="in-panel" />
          )}
        </div>
      </div>

      <div className="kpis">
        <Kpi
          label="Confirmados"
          value={a.confirmed}
          sub={`${a.people} personas con acompañantes`}
        />
        <Kpi label="Pendientes" value={a.pending} sub={`${a.declined} no asisten`} />
        <Kpi
          label="Tareas hechas"
          value={`${t.done}/${t.total}`}
          sub={`${t.uncoveredSlots} cupos sin cubrir`}
        />
        <Kpi label="Compras" value={`${s.items.bought}/${s.items.total}`} sub="compradas" />
        <Kpi label="Presupuesto" value={fmtMoney(s.economy.budget)} sub="estimado de la lista" />
        <Kpi
          label="Gasto real"
          value={fmtMoney(s.economy.expenses)}
          sub={
            s.economy.costPerPerson ? `${fmtMoney(s.economy.costPerPerson)} por persona` : undefined
          }
        />
        <Kpi
          label="Cuota"
          value={fmtMoney(s.economy.quotaPerUnit)}
          sub={s.economy.collectedPct !== null ? `${s.economy.collectedPct}% recaudado` : undefined}
        />
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head">
            <h2>Confirmados por área</h2>
            <Link className="btn btn-sm" href="/panel/asistentes">
              Ver lista
            </Link>
          </div>
          <Bars
            rows={a.byArea.map((x) => ({
              label: x.area,
              value: x.people,
              title: `${x.area}: ${x.confirmed} confirmados, ${x.people} personas`,
            }))}
          />
        </div>

        <div className="stack">
          <div className="card">
            <h2>Respuestas</h2>
            <SegBar
              parts={[
                { label: "Confirmados", value: a.confirmed, color: "var(--c1)" },
                { label: "Pendientes", value: a.pending, color: "var(--c5)" },
                { label: "No asisten", value: a.declined, color: "var(--c6)" },
              ]}
            />
            <p className="small muted" style={{ marginBottom: 4 }}>
              Respondió el {Math.round(respondedPct)}%
            </p>
            <Progress value={respondedPct} />
          </div>
          <div className="card">
            <h2>Tareas</h2>
            <SegBar
              parts={[
                { label: "Por hacer", value: t.todo, color: "var(--c5)" },
                { label: "En curso", value: t.inProgress, color: "var(--c2)" },
                { label: "Hechas", value: t.done, color: "var(--c1)" },
              ]}
            />
            <p className="small muted" style={{ margin: "8px 0 0" }}>
              {t.confirmedWithoutTask} confirmados todavía sin tarea asignada.
            </p>
          </div>
          <div className="card">
            <h2>Preferencias de comida</h2>
            <Bars rows={a.diets.map((d) => ({ label: d.diet, value: d.count }))} />
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h2>Alertas</h2>
          {editor && (
            <Link className="btn btn-sm" href="/panel/gastos">
              Ver división
            </Link>
          )}
        </div>
        {s.alerts.length === 0 ? (
          <p className="muted">Sin alertas. ✔️</p>
        ) : (
          <ul className="alerts">
            {s.alerts.map((al, i) => (
              <li key={i}>
                <span aria-hidden="true">{ALERT_ICON[al.level]}</span>
                <span>{al.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
