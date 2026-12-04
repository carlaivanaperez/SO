// Tipos de respuesta de la API (los consume la web). Los Decimal de Prisma
// se serializan como number en estas vistas.
import type {
  AttendanceStatusDTO,
  ItemStatusDTO,
  MenuMomentDTO,
  PaymentTypeDTO,
  TaskStatusDTO,
} from "./event";
import type { DivisionResult } from "./division";

export type EventDTO = {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  dinnerTime: string;
  arrivalTime: string | null;
  venue: string;
  address: string | null;
  mapsUrl: string | null;
  publicNotes: string | null;
  quotaOverride: number | null;
  chargeCompanions: boolean;
  calcBasePeople: number;
  isCurrent: boolean;
  closedAt: string | null;
  closingNotes: string | null;
};

/** Lo único que se publica sin login: sin nombres ni montos. */
export type PublicEventDTO = {
  name: string;
  date: string;
  dinnerTime: string;
  arrivalTime: string | null;
  venue: string;
  address: string | null;
  mapsUrl: string | null;
  publicNotes: string | null;
  confirmedPeople: number;
  closed: boolean;
  menu: { moment: MenuMomentDTO; label: string; items: string[] }[];
};

export type AreaDTO = { id: string; name: string; sortOrder: number; people: number };

export type PersonDTO = {
  id: string;
  firstName: string;
  lastName: string;
  areaId: string | null;
  area: string | null;
  email: string | null;
  phone: string | null;
  active: boolean;
};

export type AttendanceDTO = {
  id: string;
  personId: string;
  name: string;
  area: string | null;
  status: AttendanceStatusDTO;
  companions: number;
  people: number; // 1 + acompañantes si confirmó
  diet: string | null;
  respondedAt: string | null;
  comment: string | null;
  contributes: boolean;
  exemptReason: string | null;
  attended: boolean | null;
  tasks: string[];
};

export type TaskDTO = {
  id: string;
  title: string;
  slots: number;
  status: TaskStatusDTO;
  notes: string | null;
  sortOrder: number;
  people: { id: string; name: string; status: AttendanceStatusDTO | null }[];
  uncovered: number; // cupos sin cubrir
};

export type ItemDTO = {
  id: string;
  moment: MenuMomentDTO;
  category: string;
  name: string;
  presentation: string | null;
  quantity: number;
  unit: string;
  unitPrice: number | null;
  estimatedCost: number | null;
  purchasedQty: number | null;
  status: ItemStatusDTO;
  responsibleId: string | null;
  responsible: string | null;
  inCalculator: boolean;
  sortOrder: number;
};

export type ExpenseDTO = {
  id: string;
  date: string;
  category: string;
  description: string;
  vendor: string | null;
  amount: number;
  /** Parte que se divide entre todos (null = todo el monto). */
  sharedAmount: number | null;
  method: string | null;
  paidById: string | null;
  paidBy: string | null;
};

export type PaymentDTO = {
  id: string;
  personId: string;
  person: string;
  type: PaymentTypeDTO;
  amount: number;
  date: string;
  method: string | null;
  notes: string | null;
};

export type Alert = { level: "info" | "warning" | "critical"; text: string };

export type SummaryDTO = {
  event: EventDTO;
  attendance: {
    invited: number;
    confirmed: number;
    pending: number;
    declined: number;
    people: number;
    byArea: { area: string; confirmed: number; people: number }[];
    diets: { diet: string; count: number }[];
  };
  tasks: {
    total: number;
    todo: number;
    inProgress: number;
    done: number;
    uncoveredSlots: number;
    confirmedWithoutTask: number;
  };
  items: { total: number; bought: number; withoutResponsible: number };
  economy: {
    budget: number | null; // costo estimado de la lista de compras
    expenses: number; // gasto real
    costPerPerson: number | null;
    quotaPerUnit: number | null;
    collectedPct: number | null; // solo totales, sin detalle individual
  };
  alerts: Alert[];
};

export type DivisionDTO = DivisionResult;

export type ClosingDTO = {
  state: "OPEN" | "CLOSED" | "NO_DATA";
  closedAt: string | null;
  closingNotes: string | null;
  attendance: { confirmed: number; people: number; attended: number | null };
  budget: number | null;
  expenses: number;
  byCategory: { category: string; amount: number }[];
  division: DivisionResult;
  observations: string[];
};
