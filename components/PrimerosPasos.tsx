"use client";
import Link from "next/link";
import { useState } from "react";
import { useData } from "./DataProvider";
import { IconAdelante, IconCheck } from "./icons";
import { REGISTRAR } from "./Shell";
import { cx } from "./ui";
import { creditos, debitos } from "@/lib/cuentas";

const OCULTO = "kakeibo:primeros-pasos-oculto";

export interface Paso {
  id: string;
  titulo: string;
  detalle: string;
  href: string;
  hecho: boolean;
}

/** Los pasos para empezar, en el orden en que más rinden. `hayMovimientos` es `null` mientras carga. */
export function usePasos(hayMovimientos: boolean | null): Paso[] | null {
  const { db } = useData();
  if (hayMovimientos === null) return null;
  const pres = Object.values(db.settings.presupuestos ?? {}).some((v) => v > 0) || (db.settings.metaAhorro ?? 0) > 0;
  return [
    { id: "debito", titulo: "Agrega tu tarjeta de débito", detalle: "Con su saldo de hoy, para saber cuánto puedes gastar", href: "/tarjetas?nueva=debito", hecho: debitos(db.cards).length > 0 },
    { id: "gasto", titulo: "Registra tu primer gasto", detalle: "Toca «+ Registrar» cada vez que pagues algo", href: REGISTRAR, hecho: hayMovimientos },
    { id: "fijos", titulo: "Anota tus gastos e ingresos fijos", detalle: "Renta, suscripciones, sueldo: te avisan qué falta", href: "/movimientos#fijos", hecho: db.fijos.length > 0 },
    { id: "presupuesto", titulo: "Ponle un tope a tus gastos", detalle: "Presupuesto por categoría y meta de ahorro", href: "/ajustes#presupuesto", hecho: pres },
    { id: "credito", titulo: "Agrega tu tarjeta de crédito", detalle: "Sube el PDF del estado de cuenta (opcional)", href: "/tarjetas", hecho: creditos(db.cards).length > 0 },
  ];
}

function leerOculto(): boolean {
  try {
    return window.localStorage.getItem(OCULTO) === "1";
  } catch {
    return false;
  }
}

/** Lista de primeros pasos: aparece mientras falte algo básico y se puede ocultar. */
export function PrimerosPasos({ pasos }: { pasos: Paso[] }) {
  const [oculto, setOculto] = useState(leerOculto);
  const hechos = pasos.filter((p) => p.hecho).length;
  const siguiente = pasos.find((p) => !p.hecho);
  if (oculto || !siguiente) return null;

  function ocultar() {
    try {
      window.localStorage.setItem(OCULTO, "1");
    } catch {
      /* sin almacenamiento: se oculta solo en esta visita */
    }
    setOculto(true);
  }

  return (
    <section aria-labelledby="primeros-pasos" className="mb-6 overflow-hidden rounded-2xl border border-accent/40 bg-surface">
      <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-4 sm:px-5">
        <div>
          <h2 id="primeros-pasos" className="font-semibold">Primeros pasos</h2>
          <p className="mt-0.5 text-xs text-muted">{hechos} de {pasos.length} listos · en ese orden sacas más provecho</p>
        </div>
        <button type="button" onClick={ocultar} className="press shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-muted hover:bg-surface-2 hover:text-fg">Ocultar</button>
      </div>
      <div className="mx-4 mb-2 h-1.5 overflow-hidden rounded-full bg-surface-2 sm:mx-5" aria-hidden>
        <div className="bar-fill h-full rounded-full bg-accent" style={{ transform: `scaleX(${hechos / pasos.length})` }} />
      </div>
      <ol>
        {pasos.map((p, i) => {
          const actual = p === siguiente;
          return (
            <li key={p.id} className="border-t border-border/60 first:border-t-0">
              <Link href={p.href} className={cx("group flex items-center gap-3 px-4 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 sm:px-5", actual && "bg-accent-soft/40")}>
                <span className={cx("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold", p.hecho ? "bg-ok-soft text-ok" : actual ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted")}>
                  {p.hecho ? <IconCheck size={15} /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx("block text-sm font-semibold", p.hecho && "text-muted line-through decoration-muted/60")}>{p.titulo}</span>
                  {!p.hecho && <span className="block truncate text-xs text-muted">{p.detalle}</span>}
                </span>
                {!p.hecho && <IconAdelante size={16} className="shrink-0 text-muted transition-transform duration-[var(--dur-fast)] group-hover:translate-x-0.5" />}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
