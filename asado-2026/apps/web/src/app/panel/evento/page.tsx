"use client";
import { useState } from "react";
import { fmtMoney, type EventDTO } from "@asado/shared";
import { api } from "@/lib/api";
import { useLoad, usePanel } from "@/lib/panel";
import { FormModal, type FieldDef, type FormValues } from "@/components/FormModal";
import { ErrorBox, Tag } from "@/components/ui";

const FIELDS: FieldDef[] = [
  { name: "name", label: "Nombre", required: true, full: true },
  { name: "date", label: "Fecha", type: "date", required: true },
  { name: "dinnerTime", label: "Hora de la cena", type: "time", required: true },
  { name: "arrivalTime", label: "Hora de llegada", type: "time" },
  { name: "venue", label: "Lugar", required: true },
  { name: "address", label: "Dirección" },
  { name: "mapsUrl", label: "Link de Google Maps (https://…)", full: true },
  {
    name: "publicNotes",
    label: "Información pública (se ve sin login)",
    type: "textarea",
    help: "No pongas nombres, montos ni datos personales.",
  },
  {
    name: "quotaOverride",
    label: "Cuota fija por persona ($)",
    type: "number",
    step: "0.01",
    help: "Vacío = se calcula: gastos / personas que aportan.",
  },
  {
    name: "calcBasePeople",
    label: "Personas base de la calculadora",
    type: "number",
    step: "1",
    required: true,
  },
  { name: "chargeCompanions", label: "Los acompañantes pagan cuota", type: "checkbox" },
  {
    name: "isCurrent",
    label: "Es el evento vigente (el que muestra el panel y la página pública)",
    type: "checkbox",
  },
];

export default function EventPage() {
  const { event, editor, reloadEvent } = usePanel();
  const events = useLoad(() => api.events(), []);
  const [modal, setModal] = useState<{ row?: EventDTO } | null>(null);

  async function save(v: FormValues) {
    const body = { ...v, calcBasePeople: v.calcBasePeople ?? 26 };
    if (modal?.row) await api.updateEvent(modal.row.id, body as never);
    else await api.createEvent(body as never);
    await reloadEvent();
    events.reload();
  }

  const row = (label: string, value: React.ReactNode) => (
    <tr>
      <th style={{ width: "40%" }}>{label}</th>
      <td>{value ?? <span className="muted">—</span>}</td>
    </tr>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Evento</h1>
          <p className="muted">Datos generales, cuota y configuración.</p>
        </div>
        {editor && (
          <div className="row">
            {event && (
              <button className="btn btn-primary" onClick={() => setModal({ row: event })}>
                Editar evento
              </button>
            )}
            <button className="btn" onClick={() => setModal({})}>
              + Nuevo evento
            </button>
          </div>
        )}
      </div>
      <ErrorBox error={events.error} />
      {event ? (
        <div className="card">
          <table className="table">
            <tbody>
              {row("Nombre", event.name)}
              {row("Fecha", event.date.split("-").reverse().join("/"))}
              {row("Cena", `${event.dinnerTime} h`)}
              {row("Llegada", event.arrivalTime ? `${event.arrivalTime} h` : null)}
              {row("Lugar", event.venue)}
              {row("Dirección", event.address)}
              {row(
                "Mapa",
                event.mapsUrl ? (
                  <a href={event.mapsUrl} target="_blank" rel="noopener noreferrer">
                    Abrir
                  </a>
                ) : null
              )}
              {row("Info pública", event.publicNotes)}
              {row(
                "Cuota",
                event.quotaOverride !== null
                  ? `${fmtMoney(event.quotaOverride)} (fija)`
                  : "Calculada automáticamente"
              )}
              {row("Acompañantes", event.chargeCompanions ? "Pagan cuota" : "No pagan")}
              {row("Base de la calculadora", `${event.calcBasePeople} personas`)}
              {row(
                "Estado",
                event.closedAt ? <Tag tone="ok">Cerrado</Tag> : <Tag tone="warn">Abierto</Tag>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="alert alert-info">
          Todavía no hay eventos. {editor ? "Creá uno con “Nuevo evento”." : ""}
        </p>
      )}
      {(events.data?.length ?? 0) > 1 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2>Todos los eventos</h2>
          <table className="table">
            <tbody>
              {events.data!.map((e) => (
                <tr key={e.id}>
                  <td>{e.name}</td>
                  <td>{e.date.split("-").reverse().join("/")}</td>
                  <td>
                    {e.isCurrent ? (
                      <Tag tone="ok">Vigente</Tag>
                    ) : (
                      editor && (
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            await api.updateEvent(e.id, { isCurrent: true });
                            await reloadEvent();
                            events.reload();
                          }}
                        >
                          Hacer vigente
                        </button>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal && (
        <FormModal
          title={modal.row ? "Editar evento" : "Nuevo evento"}
          fields={FIELDS}
          initial={
            modal.row
              ? { ...modal.row }
              : { dinnerTime: "22:30", calcBasePeople: 26, chargeCompanions: true, isCurrent: true }
          }
          onSubmit={save}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
