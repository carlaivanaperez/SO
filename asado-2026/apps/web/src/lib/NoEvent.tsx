"use client";
import Link from "next/link";

export function NoEvent() {
  return (
    <div className="card">
      <h2>Todavía no hay un evento cargado</h2>
      <p className="muted">
        Creá el evento en <Link href="/panel/evento">Evento</Link> para empezar a cargar asistentes,
        tareas y compras.
      </p>
    </div>
  );
}
