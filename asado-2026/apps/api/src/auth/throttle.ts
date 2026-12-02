// Bloqueo simple de fuerza bruta en memoria: 5 intentos fallidos por
// email+IP en 10 minutos bloquean ese par durante 10 minutos.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 5;

type Entry = { fails: number; first: number; lockedUntil: number };

export class LoginThrottle {
  private readonly map = new Map<string, Entry>();

  isLocked(key: string, now = Date.now()): boolean {
    const e = this.map.get(key);
    return !!e && e.lockedUntil > now;
  }

  fail(key: string, now = Date.now()): void {
    const e = this.map.get(key);
    if (!e || now - e.first > WINDOW_MS) {
      this.map.set(key, { fails: 1, first: now, lockedUntil: 0 });
      return;
    }
    e.fails += 1;
    if (e.fails >= MAX_FAILS) e.lockedUntil = now + WINDOW_MS;
  }

  success(key: string): void {
    this.map.delete(key);
  }
}
