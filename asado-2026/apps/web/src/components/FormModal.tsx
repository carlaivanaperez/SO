"use client";
// Formulario genérico en un modal. Lo usan todos los ABM del panel.
import { useEffect, useState, type FormEvent } from "react";

export type FieldDef = {
  name: string;
  label: string;
  type?:
    | "text"
    | "number"
    | "date"
    | "time"
    | "email"
    | "password"
    | "textarea"
    | "select"
    | "checkbox"
    | "multiselect";
  options?: { value: string; label: string }[];
  required?: boolean;
  step?: string;
  placeholder?: string;
  help?: string;
  full?: boolean; // ocupa todo el ancho
};

export type FormValues = Record<string, unknown>;

export function FormModal({
  title,
  fields,
  initial,
  onSubmit,
  onClose,
  submitLabel = "Guardar",
}: {
  title: string;
  fields: FieldDef[];
  initial: FormValues;
  onSubmit: (values: FormValues) => Promise<void>;
  onClose: () => void;
  submitLabel?: string;
}) {
  const [values, setValues] = useState<FormValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (k: string, v: unknown) => setValues((s) => ({ ...s, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      // Normaliza: "" → null en campos opcionales; números como number.
      const out: FormValues = {};
      for (const f of fields) {
        const v = values[f.name];
        if (f.type === "checkbox") out[f.name] = !!v;
        else if (f.type === "multiselect") out[f.name] = (v as string[]) ?? [];
        else if (v === "" || v === undefined) out[f.name] = null;
        else if (f.type === "number") out[f.name] = Number(String(v).replace(",", "."));
        else out[f.name] = v;
      }
      await onSubmit(out);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-head">
          <h2 id="modal-title">{title}</h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>
        <form onSubmit={submit}>
          <div className="form-grid">
            {fields.map((f) => {
              const v = values[f.name];
              const common = { id: `f-${f.name}`, name: f.name, required: f.required };
              if (f.type === "checkbox") {
                return (
                  <label className="check" key={f.name} style={{ gridColumn: "1 / -1" }}>
                    <input
                      {...common}
                      type="checkbox"
                      checked={!!v}
                      onChange={(e) => set(f.name, e.target.checked)}
                    />
                    <span>
                      {f.label}
                      {f.help ? <span className="muted small"> — {f.help}</span> : null}
                    </span>
                  </label>
                );
              }
              return (
                <div
                  className="field"
                  key={f.name}
                  style={
                    f.full || f.type === "textarea" || f.type === "multiselect"
                      ? { gridColumn: "1 / -1" }
                      : undefined
                  }
                >
                  <label className="label" htmlFor={common.id}>
                    {f.label}
                    {f.required ? " *" : ""}
                  </label>
                  {f.type === "textarea" ? (
                    <textarea
                      {...common}
                      className="input"
                      value={(v as string) ?? ""}
                      onChange={(e) => set(f.name, e.target.value)}
                    />
                  ) : f.type === "select" ? (
                    <select
                      {...common}
                      className="input"
                      value={(v as string) ?? ""}
                      onChange={(e) => set(f.name, e.target.value)}
                    >
                      {!f.required && <option value="">—</option>}
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : f.type === "multiselect" ? (
                    <select
                      {...common}
                      multiple
                      className="input"
                      style={{ minHeight: 140 }}
                      value={(v as string[]) ?? []}
                      onChange={(e) =>
                        set(
                          f.name,
                          Array.from(e.target.selectedOptions).map((o) => o.value)
                        )
                      }
                    >
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      {...common}
                      className="input"
                      type={f.type ?? "text"}
                      step={f.step}
                      placeholder={f.placeholder}
                      inputMode={f.type === "number" ? "decimal" : undefined}
                      value={v === null || v === undefined ? "" : String(v)}
                      onChange={(e) => set(f.name, e.target.value)}
                    />
                  )}
                  {f.help ? <span className="muted small">{f.help}</span> : null}
                </div>
              );
            })}
          </div>
          {error && <p className="alert alert-error">⚠️ {error}</p>}
          <div className="modal-foot">
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Guardando…" : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
