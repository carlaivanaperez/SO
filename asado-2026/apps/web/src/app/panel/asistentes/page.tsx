"use client";
import { useMemo, useState } from "react";
import {
  attendanceStatusLabels,
  dietOptions,
  type AttendanceDTO,
  type AttendanceStatusDTO,
} from "@asado/shared";
import { api } from "@/lib/api";
import { confirmAndRun, useLoad, usePanel } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { FormModal, type FieldDef, type FormValues } from "@/components/FormModal";
import { downloadCsv, ErrorBox, Kpi, Loading, Tag, type Tone } from "@/components/ui";

const TONE: Record<AttendanceStatusDTO, Tone> = {
  CONFIRMED: "ok",
  PENDING: "warn",
  DECLINED: "mute",
};
const statusOptions = Object.entries(attendanceStatusLabels).map(([value, label]) => ({
  value,
  label,
}));

export default function AttendancePage() {
  const { event, editor } = usePanel();
  const ev = event?.id ?? "";
  const list = useLoad(() => (ev ? api.attendance(ev) : Promise.resolve([])), [ev]);
  const people = useLoad(() => (editor ? api.people() : Promise.resolve([])), [editor]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [area, setArea] = useState("");
  const [modal, setModal] = useState<{ row?: AttendanceDTO } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const rows = list.data ?? [];
  const areas = useMemo(
    () =>
      [...new Set(rows.map((r) => r.area ?? "Sin área"))].sort((a, b) => a.localeCompare(b, "es")),
    [rows]
  );
  const filtered = rows.filter(
    (r) =>
      (!status || r.status === status) &&
      (!area || (r.area ?? "Sin área") === area) &&
      (!q || `${r.name} ${r.comment ?? ""}`.toLowerCase().includes(q.toLowerCase()))
  );

  if (!event) return <NoEvent />;

  const inList = new Set(rows.map((r) => r.personId));
  const available = (people.data ?? []).filter((p) => p.active && !inList.has(p.id));

  const fields = (isNew: boolean): FieldDef[] => [
    ...(isNew
      ? [
          {
            name: "personId",
            label: "Persona",
            type: "select" as const,
            required: true,
            options: available.map((p) => ({
              value: p.id,
              label: `${p.lastName}, ${p.firstName}${p.area ? ` (${p.area})` : ""}`,
            })),
          },
        ]
      : []),
    { name: "status", label: "Estado", type: "select", required: true, options: statusOptions },
    { name: "companions", label: "Acompañantes", type: "number", step: "1" },
    {
      name: "diet",
      label: "Preferencia de comida",
      type: "select",
      options: dietOptions.map((d) => ({ value: d, label: d })),
    },
    { name: "respondedAt", label: "Fecha de respuesta", type: "date" },
    { name: "comment", label: "Comentario", type: "textarea" },
    {
      name: "contributes",
      label: "Aporta a la división del gasto",
      type: "checkbox",
      help: "desmarcar para quien no paga cuota (donó, invitado, se retiró…)",
    },
    { name: "exemptReason", label: "Motivo de la excepción", help: "solo si no aporta" },
    ...(!isNew
      ? [
          {
            name: "attendedSel",
            label: "¿Asistió? (cargar después del evento)",
            type: "select" as const,
            options: [
              { value: "yes", label: "Sí" },
              { value: "no", label: "No" },
            ],
          },
        ]
      : []),
  ];

  async function save(values: FormValues) {
    const { attendedSel, ...rest } = values;
    const body = {
      ...rest,
      companions: values.companions ?? 0,
      ...(modal?.row
        ? { attended: attendedSel === "yes" ? true : attendedSel === "no" ? false : null }
        : {}),
    };
    if (modal?.row) await api.updateAttendance(modal.row.id, body as never);
    else await api.createAttendance(ev, body as never);
    list.reload();
  }

  const count = (s: AttendanceStatusDTO) => rows.filter((r) => r.status === s).length;
  const inconsistent = rows.filter((r) => r.status !== "CONFIRMED" && r.tasks.length > 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Asistentes</h1>
          <p className="muted">Lista de invitados del evento, respuestas y preferencias.</p>
        </div>
        <div className="row no-print">
          <button
            className="btn"
            onClick={() =>
              downloadCsv(
                "asistentes",
                [
                  "Persona",
                  "Área",
                  "Estado",
                  "Acompañantes",
                  "Preferencia",
                  "Respondió",
                  "Comentario",
                  "Tareas",
                ],
                filtered.map((r) => [
                  r.name,
                  r.area,
                  attendanceStatusLabels[r.status],
                  r.companions,
                  r.diet,
                  r.respondedAt,
                  r.comment,
                  r.tasks.join(" / "),
                ])
              )
            }
          >
            Exportar CSV
          </button>
          {editor && (
            <>
              <button
                className="btn"
                onClick={async () => {
                  const r = await api.inviteAll(ev);
                  setMsg(
                    r.added
                      ? `Se agregaron ${r.added} persona(s) como pendientes.`
                      : "Todas las personas activas ya están en la lista."
                  );
                  list.reload();
                }}
              >
                Invitar a todos
              </button>
              <button
                className="btn btn-primary"
                onClick={() => setModal({})}
                disabled={!available.length}
              >
                + Agregar
              </button>
            </>
          )}
        </div>
      </div>

      <div className="kpis">
        <Kpi
          label="Confirmados"
          value={count("CONFIRMED")}
          sub={`${rows.reduce((s, r) => s + r.people, 0)} personas`}
        />
        <Kpi label="Pendientes" value={count("PENDING")} />
        <Kpi label="No asisten" value={count("DECLINED")} />
        <Kpi label="En la lista" value={rows.length} />
      </div>

      {msg && <p className="alert alert-ok">{msg}</p>}
      {inconsistent.length > 0 && (
        <p className="alert alert-warn">
          ⚠️ {inconsistent.length} persona(s) tienen tareas pero no están confirmadas:{" "}
          {inconsistent.map((r) => r.name).join("; ")}.
        </p>
      )}
      <ErrorBox error={list.error} />

      <div className="filters no-print">
        <input
          className="input"
          placeholder="Buscar…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar"
        />
        <select
          className="input"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Estado"
        >
          <option value="">Todos los estados</option>
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          aria-label="Área"
        >
          <option value="">Todas las áreas</option>
          {areas.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>

      {!list.data ? (
        <Loading />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Persona</th>
                <th>Área</th>
                <th>Estado</th>
                <th className="num">Acomp.</th>
                <th>Preferencia</th>
                <th>Tareas</th>
                <th>Comentario</th>
                {editor && <th />}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.name}</b>
                    {!r.contributes && (
                      <div className="small muted">
                        Exceptuado{r.exemptReason ? `: ${r.exemptReason}` : ""}
                      </div>
                    )}
                    {r.attended !== null && (
                      <div className="small muted">{r.attended ? "✔ Asistió" : "✘ No asistió"}</div>
                    )}
                  </td>
                  <td>{r.area ?? <span className="muted">—</span>}</td>
                  <td>
                    <Tag tone={TONE[r.status]}>{attendanceStatusLabels[r.status]}</Tag>
                  </td>
                  <td className="num">{r.companions || ""}</td>
                  <td>{r.diet ?? <span className="muted">—</span>}</td>
                  <td className="small">
                    {r.tasks.join(", ") || <span className="muted">—</span>}
                  </td>
                  <td className="small">{r.comment}</td>
                  {editor && (
                    <td className="actions">
                      <button className="btn btn-sm" onClick={() => setModal({ row: r })}>
                        Editar
                      </button>{" "}
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          confirmAndRun(
                            `¿Quitar a ${r.name} de la lista?`,
                            () => api.deleteAttendance(r.id),
                            list.reload
                          )
                        }
                      >
                        Quitar
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted">
                    Sin resultados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <FormModal
          title={modal.row ? `Editar — ${modal.row.name}` : "Agregar a la lista"}
          fields={fields(!modal.row)}
          initial={
            modal.row
              ? {
                  ...modal.row,
                  attendedSel: modal.row.attended === null ? "" : modal.row.attended ? "yes" : "no",
                }
              : {
                  personId: available[0]?.id ?? "",
                  status: "CONFIRMED",
                  companions: 0,
                  diet: "Común",
                  contributes: true,
                  respondedAt: new Date().toISOString().slice(0, 10),
                }
          }
          onSubmit={save}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
