"use client";
import { useEffect, useState } from "react";

/** Cuenta regresiva hasta la fecha/hora del evento (hora de Argentina, UTC−3). */
export function Countdown({
  date,
  time,
  className = "",
}: {
  date: string;
  time: string;
  className?: string;
}) {
  const target = new Date(`${date}T${time}:00-03:00`).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return <div className={`countdown ${className}`} aria-hidden="true" />;
  const diff = target - now;
  if (diff <= 0) {
    return (
      <p className={`countdown ${className}`} style={{ fontSize: "1.2rem" }}>
        {diff > -6 * 3600_000 ? "🔥 ¡Es hoy! El fuego ya está prendido." : "¡Gracias por venir! 🙌"}
      </p>
    );
  }
  const s = Math.floor(diff / 1000);
  const parts = [
    { v: Math.floor(s / 86400), l: "días" },
    { v: Math.floor((s % 86400) / 3600), l: "horas" },
    { v: Math.floor((s % 3600) / 60), l: "min" },
    { v: s % 60, l: "seg" },
  ];
  return (
    <div className={`countdown ${className}`} role="timer" aria-live="off">
      {parts.map((p) => (
        <div key={p.l}>
          <b>{String(p.v).padStart(2, "0")}</b>
          <span>{p.l}</span>
        </div>
      ))}
    </div>
  );
}
