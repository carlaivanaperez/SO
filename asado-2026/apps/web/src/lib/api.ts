// Cliente HTTP hacia la API. Los tipos vienen de @asado/shared, así front y
// back no se desincronizan.
import type {
  AreaDTO,
  AreaInput,
  AttendanceDTO,
  AttendanceInput,
  AuthResponse,
  ChangePasswordInput,
  ClosingDTO,
  ClosingInput,
  DivisionDTO,
  EventDTO,
  EventInput,
  ExpenseDTO,
  ExpenseInput,
  ItemDTO,
  ItemInput,
  LoginInput,
  PaymentDTO,
  PaymentInput,
  PersonDTO,
  PersonInput,
  PublicEventDTO,
  RegisterInput,
  StaffUser,
  SummaryDTO,
  TaskDTO,
  TaskInput,
  UpdateAttendanceInput,
  UpdateEventInput,
  UpdateExpenseInput,
  UpdateItemInput,
  UpdatePersonInput,
  UpdateTaskInput,
  UpdateUserInput,
} from "@asado/shared";
import { getToken } from "./auth";

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers, cache: "no-store" });
  } catch {
    throw new ApiError("No se pudo conectar con el servidor. Probá de nuevo en un momento.", 0);
  }
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      const body = await res.json();
      if (body?.issues?.length) {
        msg = body.issues
          .map(
            (i: { path: string[]; message: string }) =>
              `${i.path.join(".") || "dato"}: ${i.message}`
          )
          .join(" · ");
      } else if (body?.message) {
        msg = Array.isArray(body.message) ? body.message.join(", ") : body.message;
      }
    } catch {
      /* sin body JSON */
    }
    throw new ApiError(msg, res.status);
  }
  return res.json() as Promise<T>;
}

const get = <T>(p: string) => request<T>(p);
const post = <T>(p: string, body?: unknown) =>
  request<T>(p, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(p: string, body: unknown) =>
  request<T>(p, { method: "PATCH", body: JSON.stringify(body) });
const del = (p: string) => request<{ ok: boolean }>(p, { method: "DELETE" });

export const api = {
  login: (i: LoginInput) => post<AuthResponse>("/api/auth/login", i),
  me: () => get<StaffUser>("/api/auth/me"),
  changePassword: (i: ChangePasswordInput) => post("/api/auth/password", i),
  users: () => get<StaffUser[]>("/api/auth/users"),
  createUser: (i: RegisterInput) => post<StaffUser>("/api/auth/users", i),
  updateUser: (id: string, i: UpdateUserInput) => patch<StaffUser>(`/api/auth/users/${id}`, i),

  publicEvent: () => get<PublicEventDTO>("/api/public/event"),
  currentEvent: () => get<EventDTO>("/api/events/current"),
  events: () => get<EventDTO[]>("/api/events"),
  createEvent: (i: EventInput) => post<EventDTO>("/api/events", i),
  updateEvent: (id: string, i: UpdateEventInput) => patch<EventDTO>(`/api/events/${id}`, i),
  setClosing: (id: string, i: ClosingInput) => patch<EventDTO>(`/api/events/${id}/closing`, i),

  summary: (ev: string) => get<SummaryDTO>(`/api/events/${ev}/summary`),
  division: (ev: string) => get<DivisionDTO>(`/api/events/${ev}/division`),
  closing: (ev: string) => get<ClosingDTO>(`/api/events/${ev}/closing`),

  areas: () => get<AreaDTO[]>("/api/areas"),
  createArea: (i: AreaInput) => post("/api/areas", i),
  updateArea: (id: string, i: Partial<AreaInput>) => patch(`/api/areas/${id}`, i),
  deleteArea: (id: string) => del(`/api/areas/${id}`),

  people: () => get<PersonDTO[]>("/api/people"),
  createPerson: (i: PersonInput) => post<PersonDTO>("/api/people", i),
  updatePerson: (id: string, i: UpdatePersonInput) => patch<PersonDTO>(`/api/people/${id}`, i),
  deletePerson: (id: string) => del(`/api/people/${id}`),

  attendance: (ev: string) => get<AttendanceDTO[]>(`/api/events/${ev}/attendance`),
  createAttendance: (ev: string, i: AttendanceInput) => post(`/api/events/${ev}/attendance`, i),
  inviteAll: (ev: string) => post<{ added: number }>(`/api/events/${ev}/attendance/invite-all`),
  updateAttendance: (id: string, i: UpdateAttendanceInput) => patch(`/api/attendance/${id}`, i),
  deleteAttendance: (id: string) => del(`/api/attendance/${id}`),

  tasks: (ev: string) => get<TaskDTO[]>(`/api/events/${ev}/tasks`),
  createTask: (ev: string, i: TaskInput) => post(`/api/events/${ev}/tasks`, i),
  updateTask: (id: string, i: UpdateTaskInput) => patch(`/api/tasks/${id}`, i),
  deleteTask: (id: string) => del(`/api/tasks/${id}`),

  items: (ev: string) => get<ItemDTO[]>(`/api/events/${ev}/items`),
  createItem: (ev: string, i: ItemInput) => post(`/api/events/${ev}/items`, i),
  updateItem: (id: string, i: UpdateItemInput) => patch(`/api/items/${id}`, i),
  deleteItem: (id: string) => del(`/api/items/${id}`),

  expenses: (ev: string) => get<ExpenseDTO[]>(`/api/events/${ev}/expenses`),
  createExpense: (ev: string, i: ExpenseInput) => post(`/api/events/${ev}/expenses`, i),
  updateExpense: (id: string, i: UpdateExpenseInput) => patch(`/api/expenses/${id}`, i),
  deleteExpense: (id: string) => del(`/api/expenses/${id}`),

  payments: (ev: string) => get<PaymentDTO[]>(`/api/events/${ev}/payments`),
  createPayment: (ev: string, i: PaymentInput) => post(`/api/events/${ev}/payments`, i),
  deletePayment: (id: string) => del(`/api/payments/${id}`),
};
