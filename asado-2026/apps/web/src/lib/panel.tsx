"use client";
// Contexto del panel: usuario logueado + evento vigente. Redirige a /login si
// la sesión no es válida.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { canEdit, type EventDTO } from "@asado/shared";
import { api, ApiError } from "./api";
import { clearSession, getToken, getUser, setUser, type SessionUser } from "./auth";

type PanelCtx = {
  user: SessionUser;
  event: EventDTO | null;
  editor: boolean;
  reloadEvent: () => Promise<void>;
};

const Ctx = createContext<PanelCtx | null>(null);

export function usePanel(): PanelCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePanel fuera del panel");
  return v;
}

export function PanelProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setU] = useState<SessionUser | null>(null);
  const [event, setEvent] = useState<EventDTO | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reloadEvent = useCallback(async () => {
    try {
      setEvent(await api.currentEvent());
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setEvent(null);
      else throw e;
    }
  }, []);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    setU(getUser());
    (async () => {
      try {
        const me = await api.me();
        const u = { id: me.id, email: me.email, name: me.name, role: me.role };
        setUser(u);
        setU(u);
        await reloadEvent();
        setReady(true);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          clearSession();
          router.replace("/login");
        } else setError(e instanceof Error ? e.message : "Error al cargar");
      }
    })();
  }, [router, reloadEvent]);

  if (error)
    return (
      <p className="container alert alert-error" style={{ marginTop: 24 }}>
        ⚠️ {error}
      </p>
    );
  if (!ready || !user)
    return (
      <p className="container muted" style={{ marginTop: 24 }}>
        Cargando…
      </p>
    );
  return (
    <Ctx.Provider value={{ user, event, editor: canEdit(user.role), reloadEvent }}>
      {children}
    </Ctx.Provider>
  );
}

/** Carga datos con manejo de 401 (→ login) y error. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const router = useRouter();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    fn()
      .then((d) => alive && setData(d))
      .catch((e) => {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 401) {
          clearSession();
          router.replace("/login");
        } else setError(e instanceof Error ? e.message : "Error al cargar");
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, reload: () => setTick((t) => t + 1) };
}

/** Confirmación + acción con aviso de error. */
export async function confirmAndRun(
  message: string,
  fn: () => Promise<unknown>,
  after: () => void
) {
  if (!window.confirm(message)) return;
  try {
    await fn();
    after();
  } catch (e) {
    window.alert(e instanceof Error ? e.message : "No se pudo completar la acción");
  }
}
