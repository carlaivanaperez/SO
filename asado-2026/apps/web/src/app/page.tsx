// Página pública del evento (sin login). Muestra SOLO datos generales:
// fecha, lugar, menú y cuenta regresiva. Nunca nombres ni montos.
import Link from "next/link";
import type { PublicEventDTO } from "@asado/shared";
import { Countdown } from "@/components/Countdown";

export const revalidate = 60;

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

async function load(): Promise<PublicEventDTO | null> {
  try {
    const res = await fetch(`${API}/api/public/event`, { next: { revalidate: 60 } });
    if (!res.ok) return null;
    return (await res.json()) as PublicEventDTO;
  } catch {
    return null;
  }
}

function longDate(date: string) {
  const s = new Date(`${date}T12:00:00-03:00`).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Argentina/Buenos_Aires",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default async function PublicPage() {
  const ev = await load();
  return (
    <>
      <section className="hero">
        <div className="container">
          <div className="eyebrow">Tecnología y Producción · Fin de año</div>
          {ev ? (
            <>
              <h1>{ev.name}</h1>
              <p className="when">
                📅 {longDate(ev.date)} · 🕥 Cena {ev.dinnerTime} h
                {ev.arrivalTime ? ` (llegada ${ev.arrivalTime} h)` : ""}
                <br />
                📍 {ev.venue}
                {ev.address ? ` — ${ev.address}` : ""}
                {ev.mapsUrl ? (
                  <>
                    {" "}
                    ·{" "}
                    <a
                      href={ev.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "#d7aa54" }}
                    >
                      Cómo llegar
                    </a>
                  </>
                ) : null}
              </p>
              {!ev.closed && <Countdown date={ev.date} time={ev.dinnerTime} />}
            </>
          ) : (
            <>
              <h1>Asado de fin de año</h1>
              <p className="when">Los datos del evento todavía no están disponibles.</p>
            </>
          )}
        </div>
      </section>

      <main className="page container">
        {ev && (
          <div className="grid grid-2">
            <div className="card">
              <h2>🍖 Menú</h2>
              {ev.menu.length === 0 ? (
                <p className="muted">El menú se está definiendo.</p>
              ) : (
                ev.menu.map((m) => (
                  <div className="menu-moment" key={m.moment}>
                    <h3>{m.label}</h3>
                    <ul>
                      {m.items.map((i) => (
                        <li key={i}>{i}</li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
            <div className="stack">
              <div className="card">
                <h2>👥 Somos</h2>
                <p style={{ fontSize: "2.4rem", fontWeight: 700, margin: 0 }}>
                  {ev.confirmedPeople}
                </p>
                <p className="muted" style={{ margin: 0 }}>
                  personas confirmadas (con acompañantes)
                </p>
              </div>
              {ev.publicNotes && (
                <div className="card">
                  <h2>ℹ️ Información</h2>
                  <p style={{ whiteSpace: "pre-line", margin: 0 }}>{ev.publicNotes}</p>
                </div>
              )}
              <div className="card">
                <h2>🔐 Organización</h2>
                <p className="muted">
                  Asistentes, tareas, compras y cuentas están en el panel (requiere usuario).
                </p>
                <Link className="btn btn-primary" href="/login">
                  Ingresar al panel
                </Link>
              </div>
            </div>
          </div>
        )}
      </main>
      <footer className="footer">Asado 2026 · Departamento de Tecnología y Producción</footer>
    </>
  );
}
