"use client";
import { fmtNum, isWeight, menuMomentLabels, menuMomentOrder } from "@asado/shared";
import { api } from "@/lib/api";
import { useLoad, usePanel } from "@/lib/panel";
import { NoEvent } from "@/lib/NoEvent";
import { ErrorBox, Loading } from "@/components/ui";

const ICON = {
  APPETIZER: "🧀",
  STARTER: "🌭",
  MAIN: "🥩",
  SIDES: "🥗",
  DRINKS: "🥤",
  DESSERT: "🍰",
  OTHER: "🧊",
} as const;

export default function MenuPage() {
  const { event } = usePanel();
  const ev = event?.id ?? "";
  const items = useLoad(() => (ev ? api.items(ev) : Promise.resolve([])), [ev]);
  const att = useLoad(() => (ev ? api.attendance(ev) : Promise.resolve([])), [ev]);
  if (!event) return <NoEvent />;
  if (items.error) return <ErrorBox error={items.error} />;
  if (!items.data || !att.data) return <Loading />;

  const people = att.data.reduce((s, a) => s + a.people, 0);
  const perPerson = (q: number, unit: string) => {
    if (!people) return "—";
    if (isWeight(unit)) return `${fmtNum((q * 1000) / people)} g`;
    if (["l", "lt", "litro", "litros"].includes(unit.toLowerCase()))
      return `${fmtNum((q * 1000) / people)} ml`;
    return `${fmtNum(q / people, 2)} ${unit}`;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Menú</h1>
          <p className="muted">
            Qué se come en cada momento y cuánto toca por persona ({people} personas confirmadas).
          </p>
        </div>
        <button className="btn no-print" onClick={() => window.print()}>
          Imprimir
        </button>
      </div>
      <div className="grid grid-3">
        {menuMomentOrder.map((m) => {
          const list = items.data!.filter((i) => i.moment === m);
          if (!list.length) return null;
          return (
            <div className="card" key={m}>
              <h2>
                <span aria-hidden="true">{ICON[m]}</span> {menuMomentLabels[m]}
              </h2>
              <table className="table">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th className="num">Total</th>
                    <th className="num">Por persona</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((i) => (
                    <tr key={i.id}>
                      <td>
                        {i.name}
                        {i.presentation && <div className="small muted">{i.presentation}</div>}
                      </td>
                      <td className="num">
                        {fmtNum(i.quantity, 2)} {i.unit}
                      </td>
                      <td className="num">{perPerson(i.quantity, i.unit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
      {items.data.length === 0 && (
        <p className="muted">Todavía no hay productos cargados. Se cargan en Compras.</p>
      )}
    </>
  );
}
