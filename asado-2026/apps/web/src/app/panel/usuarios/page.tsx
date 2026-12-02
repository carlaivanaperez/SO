"use client";
import { useState } from "react";
import { roleDescriptions, roleLabels, userRoleSchema, type StaffUser } from "@asado/shared";
import { api } from "@/lib/api";
import { useLoad, usePanel } from "@/lib/panel";
import { FormModal, type FieldDef, type FormValues } from "@/components/FormModal";
import { ErrorBox, Loading, Tag } from "@/components/ui";

const roleOptions = userRoleSchema.options.map((r) => ({ value: r, label: roleLabels[r] }));

export default function UsersPage() {
  const { user } = usePanel();
  const users = useLoad(
    () => (user.role === "ADMIN" ? api.users() : Promise.resolve([])),
    [user.role]
  );
  const [modal, setModal] = useState<{ row?: StaffUser } | null>(null);
  if (user.role !== "ADMIN")
    return <p className="alert alert-warn">Solo Administración gestiona usuarios.</p>;

  const fields = (isNew: boolean): FieldDef[] => [
    { name: "name", label: "Nombre", required: true },
    ...(isNew ? [{ name: "email", label: "Email", type: "email" as const, required: true }] : []),
    { name: "role", label: "Perfil", type: "select", required: true, options: roleOptions },
    {
      name: "password",
      label: isNew ? "Contraseña inicial" : "Nueva contraseña (opcional)",
      type: "password",
      required: isNew,
      help: "Mínimo 10 caracteres, con letras y números.",
    },
    ...(!isNew ? [{ name: "active", label: "Activo", type: "checkbox" as const }] : []),
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Usuarios</h1>
          <p className="muted">Quién puede entrar al panel y con qué perfil.</p>
        </div>
        <button className="btn btn-accent" onClick={() => setModal({})}>
          + Usuario
        </button>
      </div>
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        {roleOptions.map((r) => (
          <div className="card" key={r.value}>
            <h3>{r.label}</h3>
            <p className="small muted" style={{ margin: 0 }}>
              {roleDescriptions[r.value]}
            </p>
          </div>
        ))}
      </div>
      <ErrorBox error={users.error} />
      {!users.data ? (
        <Loading />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Email</th>
                <th>Perfil</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.data.map((u) => (
                <tr key={u.id}>
                  <td>
                    {u.name}
                    {u.id === user.id && <span className="muted small"> (vos)</span>}
                  </td>
                  <td>{u.email}</td>
                  <td>{roleLabels[u.role]}</td>
                  <td>{u.active ? <Tag tone="ok">Activo</Tag> : <Tag>Inactivo</Tag>}</td>
                  <td className="actions">
                    <button className="btn btn-sm" onClick={() => setModal({ row: u })}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal && (
        <FormModal
          title={modal.row ? `Editar — ${modal.row.email}` : "Nuevo usuario"}
          fields={fields(!modal.row)}
          initial={modal.row ? { ...modal.row, password: "" } : { role: "VIEWER" }}
          onSubmit={async (v: FormValues) => {
            if (modal.row) {
              const { password, ...rest } = v;
              await api.updateUser(modal.row.id, password ? { ...rest, password } : rest);
            } else await api.createUser(v as never);
            users.reload();
          }}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
