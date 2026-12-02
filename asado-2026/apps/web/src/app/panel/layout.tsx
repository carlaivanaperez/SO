"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { roleLabels } from "@asado/shared";
import { PanelProvider, usePanel } from "@/lib/panel";
import { clearSession } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";

const TABS: { href: string; label: string; finance?: boolean; admin?: boolean }[] = [
  { href: "/panel", label: "Resumen" },
  { href: "/panel/asistentes", label: "Asistentes" },
  { href: "/panel/tareas", label: "Tareas" },
  { href: "/panel/menu", label: "Menú" },
  { href: "/panel/compras", label: "Compras" },
  { href: "/panel/gastos", label: "Gastos y división", finance: true },
  { href: "/panel/cierre", label: "Cierre", finance: true },
  { href: "/panel/personas", label: "Personas y áreas" },
  { href: "/panel/evento", label: "Evento" },
  { href: "/panel/usuarios", label: "Usuarios", admin: true },
];

function Shell({ children }: { children: ReactNode }) {
  const { user, editor } = usePanel();
  const path = usePathname();
  const router = useRouter();
  const tabs = TABS.filter((t) => (!t.finance || editor) && (!t.admin || user.role === "ADMIN"));
  return (
    <>
      <header className="topbar">
        <div className="container">
          <div className="topbar-inner">
            <Link href="/panel" className="brand">
              <span aria-hidden="true">🔥</span> Asado 2026
            </Link>
            <span className="spacer" />
            <span className="who">
              <Link href="/panel/cuenta" style={{ color: "inherit" }}>
                {user.name}
              </Link>{" "}
              · {roleLabels[user.role]}
            </span>
            <ThemeToggle />
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                clearSession();
                router.replace("/login");
              }}
            >
              Salir
            </button>
          </div>
          <nav className="tabs" aria-label="Secciones">
            {tabs.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                className={path === t.href ? "active" : ""}
                aria-current={path === t.href ? "page" : undefined}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="page container">{children}</main>
    </>
  );
}

export default function PanelLayout({ children }: { children: ReactNode }) {
  return (
    <PanelProvider>
      <Shell>{children}</Shell>
    </PanelProvider>
  );
}
