"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/api";
import { saveSession } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      saveSession(await api.login({ email, password }));
      router.push("/panel");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-wrap">
      <div style={{ position: "fixed", top: 12, right: 12 }}>
        <ThemeToggle />
      </div>
      <div className="auth-card">
        <div style={{ fontSize: 36 }} aria-hidden="true">
          🔥
        </div>
        <h1>Asado 2026</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          Panel de organización · Tecnología y Producción
        </p>
        <form onSubmit={onSubmit} style={{ marginTop: 20 }}>
          <div className="field">
            <label className="label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              className="input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="password">
              Contraseña
            </label>
            <input
              id="password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && <p className="alert alert-error">⚠️ {error}</p>}
          <button type="submit" disabled={loading} className="btn btn-primary btn-block">
            {loading ? "Ingresando…" : "Ingresar"}
          </button>
        </form>
        <p className="small muted" style={{ marginTop: 16 }}>
          <Link href="/">← Volver a la página del evento</Link>
        </p>
      </div>
    </main>
  );
}
