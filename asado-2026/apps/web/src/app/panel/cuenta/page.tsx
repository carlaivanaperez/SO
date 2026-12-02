"use client";
import { useState, type FormEvent } from "react";
import { roleDescriptions, roleLabels } from "@asado/shared";
import { api } from "@/lib/api";
import { usePanel } from "@/lib/panel";

export default function AccountPage() {
  const { user } = usePanel();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await api.changePassword({ current, next });
      setCurrent("");
      setNext("");
      setMsg({ ok: true, text: "Contraseña actualizada." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Error" });
    }
  }

  return (
    <div className="grid grid-2">
      <div className="card">
        <h1>Mi cuenta</h1>
        <p>
          <b>{user.name}</b>
          <br />
          <span className="muted">{user.email}</span>
        </p>
        <p>
          Perfil: <b>{roleLabels[user.role]}</b>
        </p>
        <p className="small muted">{roleDescriptions[user.role]}</p>
      </div>
      <form className="card" onSubmit={submit}>
        <h2>Cambiar contraseña</h2>
        <div className="field">
          <label className="label" htmlFor="cur">
            Contraseña actual
          </label>
          <input
            id="cur"
            className="input"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="nxt">
            Nueva contraseña
          </label>
          <input
            id="nxt"
            className="input"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
            minLength={10}
          />
          <span className="small muted">Mínimo 10 caracteres, con letras y números.</span>
        </div>
        {msg && <p className={`alert ${msg.ok ? "alert-ok" : "alert-error"}`}>{msg.text}</p>}
        <button className="btn btn-primary" type="submit">
          Guardar
        </button>
      </form>
    </div>
  );
}
