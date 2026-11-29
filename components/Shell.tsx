"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useData } from "./DataProvider";
import { IconAdelante, IconAhorro, IconAjustes, IconCredito, IconLibreta, IconMas, IconMenu, IconMovimientos, IconPlan, IconResumen, IconSalir, IconTarjeta } from "./icons";
import { Avatar } from "./Avatar";
import { Logo } from "./Logo";
import { ToastProvider } from "./motion";
import { Modal, Skeleton, cx } from "./ui";

/** Enlace que abre el formulario de movimiento desde cualquier pantalla. */
export const REGISTRAR = "/movimientos?nuevo=gasto";

/** Orden por frecuencia de uso: lo diario primero, lo mensual y la configuración al final. */
const NAV = [
  { href: "/", label: "Resumen", Icon: IconResumen },
  { href: "/movimientos", label: "Movimientos", Icon: IconMovimientos },
  { href: "/tarjetas", label: "Tarjetas", Icon: IconTarjeta },
  { href: "/ahorro", label: "Ahorro", Icon: IconAhorro, desc: "Lo que puedes ahorrar y tus apartados" },
  { href: "/plan", label: "Plan de abonos", Icon: IconPlan, desc: "Un abono por semana para liquidar la tarjeta" },
  { href: "/prestamos", label: "Créditos", Icon: IconCredito, desc: "Préstamos personales y su amortización" },
  { href: "/cierre", label: "Cierre de mes", Icon: IconLibreta, desc: "Las cuatro preguntas del kakeibo" },
  { href: "/ajustes", label: "Ajustes", Icon: IconAjustes, desc: "Presupuesto, categorías, respaldo y seguridad" },
];
/** En celular caben 3 pestañas + «Registrar» + «Más»; lo mensual y la configuración viven en «Más». */
const MOVIL = NAV.slice(0, 3);
const MAS = NAV.slice(3);

/** Esqueleto de una página mientras llegan los datos. */
function Cargando() {
  return (
    <div role="status" aria-label="Cargando tus datos">
      <Skeleton className="mb-2 h-7 w-40" />
      <Skeleton className="mb-6 h-4 w-28" />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <Skeleton className="h-56 rounded-2xl" />
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { db, error, ready, reload } = useData();
  const [mas, setMas] = useState(false);
  const active = (h: string) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/"));
  const enMas = [...MAS.map((n) => n.href), "/perfil", "/msi"].some(active);

  async function salir() {
    await fetch("/api/auth/logout", { method: "POST" });
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa a propósito: limpia la memoria de la cuenta anterior
    window.location.assign("/login");
  }

  const tab = (on: boolean) => cx("press flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium", on ? "text-accent-text" : "text-muted");
  const pill = (on: boolean) => cx("grid h-7 w-12 place-items-center rounded-full transition-[background-color,transform] duration-[var(--dur)] ease-[var(--ease-out)]", on ? "scale-100 bg-accent-soft" : "scale-90");
  const pestaña = (n: (typeof NAV)[number]) => (
    <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined} className={tab(active(n.href))}>
      <span className={pill(active(n.href))}><n.Icon size={20} /></span>
      {n.label}
    </Link>
  );

  return (
    <ToastProvider>
    <div className="min-h-dvh md:flex">
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-border bg-surface p-4 md:flex">
        <Logo size="sm" className="mb-5 px-1" />
        <Link href={REGISTRAR} aria-label="Registrar movimiento" className="press mb-4 flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg hover:opacity-90">
          <IconMas size={18} />Registrar
        </Link>
        <nav aria-label="Principal" className="flex flex-1 flex-col gap-1">
          {NAV.map((n, i) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={cx("press flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium", i === MOVIL.length && "mt-4", active(n.href) ? "bg-accent-soft text-accent-text" : "text-muted hover:bg-surface-2 hover:text-fg")}
            >
              <n.Icon size={18} />
              {n.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/perfil"
          aria-current={active("/perfil") ? "page" : undefined}
          className={cx("press mb-1 flex items-center gap-3 rounded-xl px-2 py-2", active("/perfil") ? "bg-accent-soft" : "hover:bg-surface-2")}
        >
          <Avatar perfil={db.perfil} size={34} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{db.perfil?.nombre || "Tu perfil"}</span>
            <span className="block truncate text-xs text-muted">{db.perfil?.correo || "Agrega tu nombre y foto"}</span>
          </span>
        </Link>
        <button onClick={salir} className="press flex items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg"><IconSalir size={18} />Cerrar sesión</button>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-10 md:pt-8">
        <div className="mx-auto max-w-5xl">
          {error && (
            <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
              <span>{error}</span>
              <button className="font-semibold underline" onClick={() => void reload()}>Reintentar</button>
            </div>
          )}
          {ready ? children : !error && <Cargando />}
        </div>
      </main>

      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {MOVIL.slice(0, 2).map(pestaña)}
        {/* lo que más se hace en la app: registrar un gasto, a un toque desde cualquier pantalla */}
        <Link href={REGISTRAR} className="press flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium text-fg">
          <span className="-mt-5 grid size-12 place-items-center rounded-full bg-accent text-accent-fg shadow-[0_8px_20px_-8px_var(--accent)] ring-4 ring-surface"><IconMas size={24} /></span>
          Registrar
        </Link>
        {MOVIL.slice(2).map(pestaña)}
        <button type="button" onClick={() => setMas(true)} aria-haspopup="dialog" className={tab(enMas)}>
          <span className={pill(enMas)}><IconMenu size={20} /></span>
          Más
        </button>
      </nav>

      <Modal open={mas} onClose={() => setMas(false)} title="Más">
        <Link href="/perfil" onClick={() => setMas(false)} className="press mb-2 flex items-center gap-3 rounded-xl bg-surface-2 p-3">
          <Avatar perfil={db.perfil} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{db.perfil?.nombre || "Tu perfil"}</span>
            <span className="block truncate text-xs text-muted">{db.perfil?.correo || "Agrega tu nombre y foto"}</span>
          </span>
          <IconAdelante size={16} className="text-muted" />
        </Link>
        <ul className="divide-y divide-border/60">
          {MAS.map((n) => (
            <li key={n.href}>
              <Link href={n.href} onClick={() => setMas(false)} aria-current={active(n.href) ? "page" : undefined} className="press flex items-center gap-3 rounded-lg px-1 py-3">
                <span className={cx("grid size-9 shrink-0 place-items-center rounded-full", active(n.href) ? "bg-accent-soft text-accent-text" : "bg-surface-2 text-muted")}><n.Icon size={18} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{n.label}</span>
                  <span className="block truncate text-xs text-muted">{n.desc}</span>
                </span>
                <IconAdelante size={16} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        <button type="button" onClick={salir} className="press mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-muted hover:bg-surface-2 hover:text-fg"><IconSalir size={18} />Cerrar sesión</button>
      </Modal>
    </div>
    </ToastProvider>
  );
}
