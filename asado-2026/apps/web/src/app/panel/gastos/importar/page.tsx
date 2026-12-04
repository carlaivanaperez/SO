"use client";
// Importar una liquidación (plan JSON): asistencia y excepciones, cuota fija,
// gastos, pagos, reintegros y donaciones. Primero muestra la vista previa;
// recién al confirmar escribe. Es idempotente: lo ya cargado no se duplica.
import { useState } from "react";
import Link from "next/link";
import { applyPlan, type PlanResult } from "@asado/shared";
import { api } from "@/lib/api";
import { usePanel } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { ErrorBox } from "@/components/ui";

export default function ImportPlanPage() {
  const { event, editor } = usePanel();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<PlanResult | null>(null);
  const [done, setDone] = useState<PlanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!event) return <NoEvent />;
  if (!editor)
    return <p className="alert alert-warn">Solo Organización y Administración pueden importar.</p>;

  const parse = () => {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("El archivo no es un JSON válido.");
    }
  };
  const run = async (dryRun: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await applyPlan(api as never, parse(), { dryRun });
      if (dryRun) {
        setPreview(r);
        setDone(null);
      } else {
        setDone(r);
        setPreview(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Importar liquidación</h1>
          <p className="muted">
            Subí el archivo <code>.json</code> con la liquidación. Primero vas a ver qué cambiaría;
            no se guarda nada hasta que confirmes. Si lo subís dos veces, lo que ya estaba cargado
            no se duplica.
          </p>
        </div>
        <Link className="btn" href="/panel/gastos">
          ← Volver a Gastos
        </Link>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ marginBottom: 12 }}>
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Archivo de liquidación"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setText(await f.text());
              setPreview(null);
              setDone(null);
            }}
          />
        </div>
        <textarea
          className="input"
          rows={6}
          placeholder="…o pegá acá el contenido del archivo"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
            setDone(null);
          }}
          style={{ fontFamily: "monospace", fontSize: "0.8rem" }}
        />
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" disabled={!text || busy} onClick={() => run(true)}>
            {busy && !preview ? "Revisando…" : "1. Revisar cambios"}
          </button>
          <button
            className="btn btn-accent"
            disabled={!preview?.ok || busy || preview.steps.length === 0}
            onClick={() => run(false)}
          >
            {busy && preview ? "Guardando…" : "2. Confirmar y guardar"}
          </button>
        </div>
      </div>

      <ErrorBox error={error} />
      {(preview || done) && <Result r={(preview ?? done)!} applied={!!done} />}
    </>
  );
}

function Result({ r, applied }: { r: PlanResult; applied: boolean }) {
  if (!r.ok)
    return (
      <div className="alert alert-warn">
        <b>No se puede importar, no se guardó nada:</b>
        <ul>
          {r.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="card">
      <div className="card-head">
        <h2>{applied ? "✔ Guardado" : "Vista previa"}</h2>
        <span className="muted small">
          {r.steps.length} cambio(s) · {r.unchanged} ya estaban cargados
        </span>
      </div>
      {applied && (
        <p>
          Listo. Revisá el resultado en <Link href="/panel/gastos">Gastos y división</Link>.
        </p>
      )}
      {r.steps.length === 0 ? (
        <p className="muted">No hay nada nuevo para cargar: todo ya estaba registrado.</p>
      ) : (
        <ul>
          {r.steps.map((s, i) => (
            <li key={i}>{s.text}</li>
          ))}
        </ul>
      )}
      <details style={{ marginTop: 12 }}>
        <summary className="muted small">Cómo se identificó a cada persona</summary>
        <ul className="small">
          {r.matches.map((m) => (
            <li key={m.name}>
              {m.name} → <b>{m.person}</b>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
