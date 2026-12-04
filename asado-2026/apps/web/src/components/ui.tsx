"use client";
import type { ReactNode } from "react";

export function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="kpi">
      <div className="k-label">{label}</div>
      <div className={`k-value${typeof value === "string" && value.length > 10 ? " long" : ""}`}>
        {value}
      </div>
      {sub ? <div className="k-sub">{sub}</div> : null}
    </div>
  );
}

export type Tone = "ok" | "warn" | "crit" | "info" | "mute";
export function Tag({ tone = "mute", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

/** Barras horizontales: una sola serie, valor rotulado al final. */
export function Bars({
  rows,
  format = (n) => String(n),
}: {
  rows: { label: string; value: number; title?: string }[];
  format?: (n: number) => string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="muted">Sin datos.</p>;
  return (
    <div className="bars" role="list">
      {rows.map((r) => (
        <div
          className="bar-row"
          role="listitem"
          key={r.label}
          title={r.title ?? `${r.label}: ${format(r.value)}`}
        >
          <span className="bar-label">{r.label}</span>
          <span className="bar-track">
            <span
              className="bar-fill"
              style={{ display: "block", width: `${(r.value / max) * 100}%` }}
            />
          </span>
          <span className="num">{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** Barra segmentada (partes de un total) con leyenda: identidad nunca solo por color. */
export function SegBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div>
      <div
        className="seg"
        role="img"
        aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(", ")}
      >
        {total === 0 ? (
          <span style={{ width: "100%", background: "var(--surface-2)" }} />
        ) : (
          parts
            .filter((p) => p.value > 0)
            .map((p) => (
              <span
                key={p.label}
                title={`${p.label}: ${p.value}`}
                style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
              />
            ))
        )}
      </div>
      <div className="legend">
        {parts.map((p) => (
          <span key={p.label}>
            <i style={{ background: p.color }} />
            {p.label}: <b>{p.value}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Progress({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      className="progress"
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: `${v}%` }} />
    </div>
  );
}

export function Loading() {
  return <p className="muted">Cargando…</p>;
}

export function ErrorBox({ error }: { error: string | null }) {
  return error ? <p className="alert alert-error">⚠️ {error}</p> : null;
}

/** Descarga un CSV (separador ; y BOM para Excel es-AR; neutraliza fórmulas). */
export function downloadCsv(
  name: string,
  header: string[],
  rows: (string | number | null | undefined)[][]
) {
  const cell = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
