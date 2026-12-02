"use client";
import { useState } from "react";
import type { AreaDTO, PersonDTO } from "@asado/shared";
import { api } from "@/lib/api";
import { confirmAndRun, useLoad, usePanel } from "@/lib/panel";
import { FormModal, type FieldDef, type FormValues } from "@/components/FormModal";
import { ErrorBox, Loading, Tag } from "@/components/ui";

export default function PeoplePage() {
  const { editor } = usePanel();
  const people = useLoad(() => api.people(), []);
  const areas = useLoad(() => api.areas(), []);
  const [pModal, setPModal] = useState<{ row?: PersonDTO } | null>(null);
  const [aModal, setAModal] = useState<{ row?: AreaDTO } | null>(null);
  const [q, setQ] = useState("");

  const areaOptions = (areas.data ?? []).map((a) => ({ value: a.id, label: a.name }));
  const pFields: FieldDef[] = [
    { name: "firstName", label: "Nombre", required: true },
    { name: "lastName", label: "Apellido", required: true },
    { name: "areaId", label: "Área", type: "select", options: areaOptions },
    { name: "email", label: "Email", type: "email" },
    { name: "phone", label: "Teléfono" },
    {
      name: "active",
      label: "Activa",
      type: "checkbox",
      help: "las inactivas no aparecen al invitar",
    },
  ];
  const aFields: FieldDef[] = [
    { name: "name", label: "Nombre del área", required: true, full: true },
    { name: "sortOrder", label: "Orden", type: "number", step: "1" },
  ];
  const reload = () => {
    people.reload();
    areas.reload();
  };
  const list = (people.data ?? []).filter(
    (p) =>
      !q || `${p.lastName} ${p.firstName} ${p.area ?? ""}`.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Personas y áreas</h1>
          <p className="muted">
            Padrón del departamento. Para sumar a alguien al evento, usá Asistentes.
          </p>
        </div>
        {editor && (
          <div className="row">
            <button className="btn" onClick={() => setAModal({})}>
              + Área
            </button>
            <button className="btn btn-accent" onClick={() => setPModal({})}>
              + Persona
            </button>
          </div>
        )}
      </div>
      <ErrorBox error={people.error || areas.error} />
      <div className="grid grid-2">
        <div className="card">
          <div className="card-head">
            <h2>Personas ({people.data?.length ?? 0})</h2>
            <input
              className="input"
              style={{ maxWidth: 240 }}
              placeholder="Buscar…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Buscar persona"
            />
          </div>
          {!people.data ? (
            <Loading />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Persona</th>
                    <th>Área</th>
                    <th>Contacto</th>
                    {editor && <th />}
                  </tr>
                </thead>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <b>
                          {p.lastName}, {p.firstName}
                        </b>{" "}
                        {!p.active && <Tag>Inactiva</Tag>}
                      </td>
                      <td>{p.area ?? <span className="muted">—</span>}</td>
                      <td className="small">{[p.email, p.phone].filter(Boolean).join(" · ")}</td>
                      {editor && (
                        <td className="actions">
                          <button className="btn btn-sm" onClick={() => setPModal({ row: p })}>
                            Editar
                          </button>{" "}
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() =>
                              confirmAndRun(
                                `¿Borrar a ${p.firstName} ${p.lastName}? Se quita también de las listas y tareas.`,
                                () => api.deletePerson(p.id),
                                reload
                              )
                            }
                          >
                            ✕
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <h2>Áreas ({areas.data?.length ?? 0})</h2>
          {!areas.data ? (
            <Loading />
          ) : (
            <table className="table">
              <tbody>
                {areas.data.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name}</td>
                    <td className="num muted">{a.people}</td>
                    {editor && (
                      <td className="actions">
                        <button className="btn btn-sm" onClick={() => setAModal({ row: a })}>
                          Editar
                        </button>{" "}
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() =>
                            confirmAndRun(
                              `¿Borrar el área ${a.name}? Sus personas quedan sin área.`,
                              () => api.deleteArea(a.id),
                              reload
                            )
                          }
                        >
                          ✕
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {pModal && (
        <FormModal
          title={pModal.row ? "Editar persona" : "Nueva persona"}
          fields={pFields}
          initial={pModal.row ? { ...pModal.row } : { active: true }}
          onSubmit={async (v: FormValues) => {
            if (pModal.row) await api.updatePerson(pModal.row.id, v);
            else await api.createPerson(v as never);
            reload();
          }}
          onClose={() => setPModal(null)}
        />
      )}
      {aModal && (
        <FormModal
          title={aModal.row ? "Editar área" : "Nueva área"}
          fields={aFields}
          initial={aModal.row ? { ...aModal.row } : { sortOrder: areas.data?.length ?? 0 }}
          onSubmit={async (v: FormValues) => {
            const body = { ...v, sortOrder: v.sortOrder ?? 0 };
            if (aModal.row) await api.updateArea(aModal.row.id, body as never);
            else await api.createArea(body as never);
            reload();
          }}
          onClose={() => setAModal(null)}
        />
      )}
    </>
  );
}
