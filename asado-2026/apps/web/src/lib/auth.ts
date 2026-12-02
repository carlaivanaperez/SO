"use client";
// Sesión del panel en localStorage: token JWT + datos del usuario.
import type { AuthResponse } from "@asado/shared";

const TOKEN_KEY = "asado.token";
const USER_KEY = "asado.user";

export type SessionUser = AuthResponse["user"];

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function saveSession(auth: AuthResponse): void {
  safe(() => {
    localStorage.setItem(TOKEN_KEY, auth.token);
    localStorage.setItem(USER_KEY, JSON.stringify(auth.user));
  }, undefined);
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return safe(() => localStorage.getItem(TOKEN_KEY), null);
}

export function getUser(): SessionUser | null {
  if (typeof window === "undefined") return null;
  return safe(() => {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  }, null);
}

export function setUser(u: SessionUser): void {
  safe(() => localStorage.setItem(USER_KEY, JSON.stringify(u)), undefined);
}

export function clearSession(): void {
  safe(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }, undefined);
}
