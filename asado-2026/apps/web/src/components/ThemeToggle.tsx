"use client";
import { useEffect, useState } from "react";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<string | null>(null);
  useEffect(() => setTheme(document.documentElement.getAttribute("data-theme") ?? "light"), []);
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("asado.theme", next);
    } catch {
      /* sin almacenamiento */
    }
    setTheme(next);
  }
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-sm ${className}`}
      onClick={toggle}
      aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema oscuro"}
      title={theme === "dark" ? "Tema claro" : "Tema oscuro"}
    >
      {theme === "dark" ? "☀️" : "🌙"}
    </button>
  );
}
