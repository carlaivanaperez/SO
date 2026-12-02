"use client";
import { useEffect, useMemo, useState } from "react";
import {
  fmtMoney,
  fmtNum,
  guideCheck,
  itemStatusLabels,
  menuMomentLabels,
  menuMomentOrder,
  scaleItems,
  type CalcItem,
  type ItemDTO,
  type ItemStatusDTO,
} from "@asado/shared";
import { api } from "@/lib/api";
import { confirmAndRun, useLoad, usePanel } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { FormModal, type FieldDef, type FormValues } from "@/components/FormModal";
import { downloadCsv, ErrorBox, Kpi, Loading, Tag, type Tone } from "@/components/ui";

const TONE: Record<ItemStatusDTO, Tone> = { PENDING: "warn", IN_PROGRESS: "info", BOUGHT: "ok" };
const CALC_KEY = "asado.calc.v1";

export default function PurchasesPage() {
  const { event, editor } = usePanel();
  const ev = event?.id ?? "";
  const items = useLoad(() => (ev ? api.items(ev) : Promise.resolve([])), [ev]);
  const att = useLoad(() => (ev ? api.attendance(ev) : Promise.resolve([])), [ev]);
  const [modal, setModal] = useState<{ row?: ItemDTO } | null>(null);
  const [fMoment, setFMoment] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fResp, setFResp] = useState("");

  if (!event) return <NoEvent />;
  const rows = items.data ?? [];
  const filtered = rows.filter(
    (r) =>
      (!fMoment || r.moment === fMoment) &&
      (!fStatus || r.status === fStatus) &&
      (!fResp || (fResp === "none" ? !r.responsibleId : !!r.responsibleId))
  );
  const total = filtered.reduce((s, r) => s + (r.estimatedCost ?? 0), 0);
  const attendees = (att.data ?? []).filter((a) => a.status !== "DECLINED");

  const fields: FieldDef[] = [
    { name: "name", label: "Producto", required: true },
    {
      name: "category",
      label: "Categoría",
      required: true,
      help: "Carne, Ensaladas, Pan, Bebidas, Postre…",
    },
    {
      name: "moment",
      label: "Momento",
      type: "select",
      required: true,
      options: menuMomentOrder.map((m) => ({ value: m, label: menuMomentLabels[m] })),
    },
    { name: "presentation", label: "Presentación", placeholder: "Botella 2,25 L" },
    { name: "quantity", label: "Cantidad", type: "number", step: "0.001", required: true },
    { name: "unit", label: "Unidad", required: true, placeholder: "kg, un, porción, l" },
    { name: "unitPrice", label: "Precio unitario ($)", type: "number", step: "0.01" },
    { name: "purchasedQty", label: "Cantidad comprada", type: "number", step: "0.001" },
    {
      name: "status",
      label: "Estado",
      type: "select",
      required: true,
      options: Object.entries(itemStatusLabels).map(([value, label]) => ({ value, label })),
    },
    {
      name: "responsibleId",
      label: "Responsable",
      type: "select",
      options: attendees.map((a) => ({ value: a.personId, label: a.name })),
    },
    { name: "sortOrder", label: "Orden", type: "number", step: "1" },
    {
      name: "inCalculator",
      label: "Usar en la calculadora",
      type: "checkbox",
      help: "comida que escala con la cantidad de personas",
    },
  ];

  async function save(v: FormValues) {
    if (modal?.row) await api.updateItem(modal.row.id, v);
    else await api.createItem(ev, v as never);
    items.reload();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Compras</h1>
          <p className="muted">Lista de compras con responsables, estado y costo estimado.</p>
        </div>
        <div className="row no-print">
          <button
            className="btn"
            onClick={() =>
              downloadCsv(
                "lista_compras",
                [
                  "Momento",
                  "Categoría",
                  "Producto",
                  "Presentación",
                  "Cantidad",
                  "Unidad",
                  "Responsable",
                  "Estado",
                  "Precio unitario",
                  "Costo estimado",
                  "Comprado",
                ],
                filtered.map((r) => [
                  menuMomentLabels[r.moment],
                  r.category,
                  r.name,
                  r.presentation,
                  r.quantity,
                  r.unit,
                  r.responsible,
                  itemStatusLabels[r.status],
                  r.unitPrice,
                  r.estimatedCost,
                  r.purchasedQty,
                ])
              )
            }
          >
            Exportar CSV
          </button>
          <button className="btn" onClick={() => window.print()}>
            Imprimir
          </button>
          {editor && (
            <button className="btn btn-accent" onClick={() => setModal({})}>
              + Producto
            </button>
          )}
        </div>
      </div>

      <div className="kpis">
        <Kpi label="Productos" value={rows.length} />
        <Kpi label="Comprados" value={rows.filter((r) => r.status === "BOUGHT").length} />
        <Kpi label="Sin responsable" value={rows.filter((r) => !r.responsibleId).length} />
        <Kpi
          label="Costo estimado"
          value={fmtMoney(rows.reduce((s, r) => s + (r.estimatedCost ?? 0), 0))}
          sub={`${rows.filter((r) => r.unitPrice === null).length} sin precio`}
        />
      </div>

      <ErrorBox error={items.error} />
      <div className="filters no-print">
        <select
          className="input"
          value={fMoment}
          onChange={(e) => setFMoment(e.target.value)}
          aria-label="Momento"
        >
          <option value="">Todos los momentos</option>
          {menuMomentOrder.map((m) => (
            <option key={m} value={m}>
              {menuMomentLabels[m]}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={fStatus}
          onChange={(e) => setFStatus(e.target.value)}
          aria-label="Estado"
        >
          <option value="">Todos los estados</option>
          {Object.entries(itemStatusLabels).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={fResp}
          onChange={(e) => setFResp(e.target.value)}
          aria-label="Responsable"
        >
          <option value="">Con y sin responsable</option>
          <option value="none">Sin responsable</option>
          <option value="some">Con responsable</option>
        </select>
      </div>

      {!items.data ? (
        <Loading />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Momento</th>
                <th className="num">Cantidad</th>
                <th>Responsable</th>
                <th>Estado</th>
                <th className="num">Precio unit.</th>
                <th className="num">Costo est.</th>
                <th className="num">Comprado</th>
                {editor && <th />}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.name}</b>
                    <div className="small muted">
                      {[r.category, r.presentation].filter(Boolean).join(" · ")}
                    </div>
                  </td>
                  <td>{menuMomentLabels[r.moment]}</td>
                  <td className="num">
                    {fmtNum(r.quantity, 3)} {r.unit}
                  </td>
                  <td>{r.responsible ?? <Tag tone="crit">A definir</Tag>}</td>
                  <td>
                    <Tag tone={TONE[r.status]}>{itemStatusLabels[r.status]}</Tag>
                  </td>
                  <td className="num">{fmtMoney(r.unitPrice)}</td>
                  <td className="num">{fmtMoney(r.estimatedCost)}</td>
                  <td className="num">
                    {r.purchasedQty === null ? "—" : fmtNum(r.purchasedQty, 3)}
                  </td>
                  {editor && (
                    <td className="actions">
                      <button className="btn btn-sm" onClick={() => setModal({ row: r })}>
                        Editar
                      </button>{" "}
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          confirmAndRun(
                            `¿Borrar "${r.name}"?`,
                            () => api.deleteItem(r.id),
                            items.reload
                          )
                        }
                      >
                        Borrar
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={6}>{filtered.length} producto(s)</td>
                <td className="num">{fmtMoney(total)}</td>
                <td colSpan={editor ? 2 : 1} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {items.data && (
        <Calculator
          items={rows.filter((r) => r.inCalculator)}
          basePeople={event.calcBasePeople}
          currentPeople={(att.data ?? []).reduce((s, a) => s + a.people, 0)}
        />
      )}

      {modal && (
        <FormModal
          title={modal.row ? "Editar producto" : "Nuevo producto"}
          fields={fields}
          initial={
            modal.row
              ? { ...modal.row }
              : {
                  moment: "MAIN",
                  unit: "kg",
                  status: "PENDING",
                  inCalculator: true,
                  sortOrder: rows.length,
                }
          }
          onSubmit={save}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}

/** Simulación local: no guarda nada en la base (solo recuerda en este navegador). */
function Calculator({
  items,
  basePeople,
  currentPeople,
}: {
  items: ItemDTO[];
  basePeople: number;
  currentPeople: number;
}) {
  const [people, setPeople] = useState<number>(currentPeople || basePeople);
  const [prices, setPrices] = useState<Record<string, number | null>>({});

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(CALC_KEY) ?? "null");
      if (s && typeof s.people === "number") setPeople(s.people);
      if (s && s.prices) setPrices(s.prices);
    } catch {
      /* sin almacenamiento */
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(CALC_KEY, JSON.stringify({ people, prices }));
    } catch {
      /* sin almacenamiento */
    }
  }, [people, prices]);

  const calcItems: CalcItem[] = useMemo(
    () =>
      items.map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        moment: menuMomentLabels[i.moment],
        quantity: i.quantity,
        unit: i.unit,
        unitPrice: i.id in prices ? prices[i.id]! : i.unitPrice,
      })),
    [items, prices]
  );
  const lines = scaleItems(calcItems, basePeople, people);
  const groups = [...new Set(lines.map((l) => l.category))];
  const total = lines.reduce((s, l) => s + (l.subtotal ?? 0), 0);
  const kg = lines.filter((l) => l.unit.toLowerCase() === "kg").reduce((s, l) => s + l.total, 0);
  const noPrice = lines.filter((l) => l.subtotal === null).length;

  return (
    <div className="card" style={{ marginTop: 24 }}>
      <div className="card-head">
        <div>
          <h2>🧮 Calculadora de cantidades</h2>
          <p className="small muted" style={{ margin: 0 }}>
            Escala la lista (armada para {basePeople} personas) a la cantidad que pongas. Es una
            simulación: no cambia los datos cargados. Confirmados hoy: {currentPeople}.
          </p>
        </div>
        <div className="row">
          <label className="label" htmlFor="calc-people">
            Comensales
          </label>
          <input
            id="calc-people"
            className="input"
            style={{ width: 100 }}
            type="number"
            min={1}
            value={people}
            onChange={(e) => setPeople(Math.max(1, Number(e.target.value) || 1))}
          />
          <button
            className="btn btn-sm"
            onClick={() => {
              setPeople(currentPeople || basePeople);
              setPrices({});
            }}
          >
            Restablecer
          </button>
        </div>
      </div>
      <div className="kpis">
        <Kpi label="Kilos a comprar" value={`${fmtNum(kg, 1)} kg`} />
        <Kpi
          label="Presupuesto simulado"
          value={total ? fmtMoney(total) : "—"}
          sub={noPrice ? `${noPrice} sin precio` : undefined}
        />
        <Kpi label="Por persona" value={total ? fmtMoney(total / people) : "—"} />
      </div>
      {lines.length === 0 ? (
        <p className="muted">No hay productos marcados para la calculadora.</p>
      ) : (
        <>
          <div className="calc-row head">
            <span>Producto</span>
            <span className="num">Por persona</span>
            <span className="num">Total</span>
            <span className="num">Precio unit.</span>
            <span className="num">Subtotal</span>
          </div>
          {groups.map((g) => {
            const gl = lines.filter((l) => l.category === g);
            const chk = guideCheck(gl, g);
            return (
              <div key={g}>
                <div className="calc-group">
                  <span>{g}</span>
                  {chk.guide && (
                    <Tag tone={chk.inRange ? "ok" : "warn"}>
                      {chk.inRange ? "✔" : "⚠"} {fmtNum(chk.value, 2)} {chk.guide.unit} · sugerido{" "}
                      {fmtNum(chk.guide.min, 2)}–{fmtNum(chk.guide.max, 2)}
                    </Tag>
                  )}
                </div>
                {gl.map((l) => (
                  <div className="calc-row" key={l.id}>
                    <span>
                      <b>{l.name}</b>
                      <br />
                      <small className="muted">{l.moment}</small>
                    </span>
                    <span className="num">
                      {l.unit.toLowerCase() === "kg"
                        ? `${fmtNum(l.perPerson * 1000)} g`
                        : `${fmtNum(l.perPerson, 2)} ${l.unit}`}
                    </span>
                    <span className="num">
                      {fmtNum(l.total, 2)} {l.unit}
                    </span>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      aria-label={`Precio unitario de ${l.name}`}
                      placeholder="Precio"
                      value={l.unitPrice ?? ""}
                      onChange={(e) =>
                        setPrices((p) => ({
                          ...p,
                          [l.id]: e.target.value === "" ? null : Number(e.target.value),
                        }))
                      }
                    />
                    <span className="num">
                      {l.subtotal === null ? (
                        <span className="muted">sin precio</span>
                      ) : (
                        fmtMoney(l.subtotal)
                      )}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
