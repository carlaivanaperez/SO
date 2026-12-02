"use client";
import { useState } from "react";
import {
  taskStatusLabels,
  taskStatusSchema,
  type TaskDTO,
  type TaskStatusDTO,
} from "@asado/shared";
import { api } from "@/lib/api";
import { confirmAndRun, useLoad, usePanel } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { FormModal, type FieldDef, type FormValues } from "@/components/FormModal";
import { ErrorBox, Kpi, Loading, Tag } from "@/components/ui";

const COLS = taskStatusSchema.options;

export default function TasksPage() {
  const { event, editor } = usePanel();
  const ev = event?.id ?? "";
  const tasks = useLoad(() => (ev ? api.tasks(ev) : Promise.resolve([])), [ev]);
  const att = useLoad(() => (ev ? api.attendance(ev) : Promise.resolve([])), [ev]);
  const [modal, setModal] = useState<{ row?: TaskDTO } | null>(null);
  const [view, setView] = useState<"kanban" | "people">("kanban");

  if (!event) return <NoEvent />;
  const list = tasks.data ?? [];
  const attendees = (att.data ?? []).filter((a) => a.status !== "DECLINED");

  const fields: FieldDef[] = [
    { name: "title", label: "Tarea", required: true, full: true },
    {
      name: "slots",
      label: "Personas necesarias (cupo)",
      type: "number",
      step: "1",
      required: true,
    },
    {
      name: "status",
      label: "Estado",
      type: "select",
      required: true,
      options: COLS.map((c) => ({ value: c, label: taskStatusLabels[c] })),
    },
    {
      name: "personIds",
      label: "Responsables (Ctrl/⌘ + clic para elegir varios)",
      type: "multiselect",
      options: attendees.map((a) => ({
        value: a.personId,
        label: `${a.name}${a.status === "PENDING" ? " (pendiente)" : ""}`,
      })),
    },
    { name: "notes", label: "Notas", type: "textarea" },
  ];

  async function save(v: FormValues) {
    if (modal?.row) await api.updateTask(modal.row.id, v);
    else await api.createTask(ev, { ...(v as object), sortOrder: list.length } as never);
    tasks.reload();
    att.reload();
  }

  async function move(t: TaskDTO, status: TaskStatusDTO) {
    await api.updateTask(t.id, { status });
    tasks.reload();
  }

  const uncovered = list.filter((t) => t.uncovered > 0);
  const withoutTask = (att.data ?? []).filter(
    (a) => a.status === "CONFIRMED" && a.tasks.length === 0
  );
  const declinedAssigned = list.flatMap((t) =>
    t.people.filter((p) => p.status === "DECLINED").map((p) => `${p.name} (${t.title})`)
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Tareas y responsabilidades</h1>
          <p className="muted">
            Quién se encarga de qué. {editor ? "Mové las tarjetas con los botones." : ""}
          </p>
        </div>
        <div className="row no-print">
          <button
            className={`btn ${view === "kanban" ? "btn-primary" : ""}`}
            onClick={() => setView("kanban")}
          >
            Tablero
          </button>
          <button
            className={`btn ${view === "people" ? "btn-primary" : ""}`}
            onClick={() => setView("people")}
          >
            Por persona
          </button>
          {editor && (
            <button className="btn btn-accent" onClick={() => setModal({})}>
              + Nueva tarea
            </button>
          )}
        </div>
      </div>

      <div className="kpis">
        <Kpi label="Tareas" value={list.length} />
        <Kpi label="Hechas" value={list.filter((t) => t.status === "DONE").length} />
        <Kpi
          label="Cupos sin cubrir"
          value={uncovered.reduce((s, t) => s + t.uncovered, 0)}
          sub={`${uncovered.length} tarea(s)`}
        />
        <Kpi label="Confirmados sin tarea" value={withoutTask.length} />
      </div>

      <ErrorBox error={tasks.error} />
      {declinedAssigned.length > 0 && (
        <p className="alert alert-error">
          ⛔ Asignados que no asisten: {declinedAssigned.join("; ")}.
        </p>
      )}

      {!tasks.data ? (
        <Loading />
      ) : view === "kanban" ? (
        <div className="kanban">
          {COLS.map((col) => {
            const items = list.filter((t) => t.status === col);
            return (
              <section className="kanban-col" key={col} aria-label={taskStatusLabels[col]}>
                <h3>
                  {taskStatusLabels[col]} <span className="muted">{items.length}</span>
                </h3>
                {items.map((t) => (
                  <article className="task" key={t.id}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <span className="t-title">{t.title}</span>
                      {t.uncovered > 0 ? (
                        <Tag tone="crit">Faltan {t.uncovered}</Tag>
                      ) : (
                        <Tag tone="ok">Cubierta</Tag>
                      )}
                    </div>
                    <div className="t-people">
                      {t.people.length ? (
                        t.people.map((p) => p.name).join(" · ")
                      ) : (
                        <span className="muted">Sin responsables</span>
                      )}
                    </div>
                    {t.notes && <div className="small muted">{t.notes}</div>}
                    {editor && (
                      <div className="row" style={{ marginTop: 6 }}>
                        {COLS.filter((c) => c !== col).map((c) => (
                          <button key={c} className="btn btn-sm" onClick={() => move(t, c)}>
                            → {taskStatusLabels[c]}
                          </button>
                        ))}
                        <button className="btn btn-sm" onClick={() => setModal({ row: t })}>
                          Editar
                        </button>
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() =>
                            confirmAndRun(
                              `¿Borrar la tarea "${t.title}"?`,
                              () => api.deleteTask(t.id),
                              tasks.reload
                            )
                          }
                        >
                          Borrar
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-2">
          <div className="card">
            <h2>Por persona</h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Persona</th>
                    <th>Tareas</th>
                  </tr>
                </thead>
                <tbody>
                  {(att.data ?? [])
                    .filter((a) => a.tasks.length)
                    .map((a) => (
                      <tr key={a.id}>
                        <td>{a.name}</td>
                        <td>{a.tasks.join(", ")}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <h2>Confirmados sin tarea</h2>
            {withoutTask.length ? (
              <ul>
                {withoutTask.map((a) => (
                  <li key={a.id}>
                    {a.name} <span className="muted small">{a.area}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Todos los confirmados tienen tarea. 🙌</p>
            )}
          </div>
        </div>
      )}

      {modal && (
        <FormModal
          title={modal.row ? "Editar tarea" : "Nueva tarea"}
          fields={fields}
          initial={
            modal.row
              ? { ...modal.row, personIds: modal.row.people.map((p) => p.id) }
              : { slots: 1, status: "TODO", personIds: [] }
          }
          onSubmit={save}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
