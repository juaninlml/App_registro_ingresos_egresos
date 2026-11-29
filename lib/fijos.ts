import { addDays, weekday } from "./dates";
import { round2 } from "./money";
import { esCredito } from "./cuentas";
import type { Card, GastoFijo, ISODate, Transaction } from "./types";

/** Fecha del gasto fijo en un mes ("YYYY-MM"); si el mes no tiene ese día, el último día del mes. */
export function fechaFijo(f: GastoFijo, month: string): ISODate {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(f.dia, last)).padStart(2, "0")}`;
}

/** Días de la semana para los fijos semanales: 1 = lunes … 7 = domingo. */
export const DIAS_SEMANA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;
export const esSemanal = (f: Pick<GastoFijo, "frecuencia">) => f.frecuencia === "semanal";

/** «Cada viernes» o «Día 15». */
export const cuandoFijo = (f: Pick<GastoFijo, "frecuencia" | "dia">) => (esSemanal(f) ? `Cada ${DIAS_SEMANA[f.dia - 1] ?? "semana"}` : `Día ${f.dia}`);

/** Semanas promedio de un mes (52 semanas / 12 meses). */
export const SEMANAS_MES = 52 / 12;

/** Lo que suma un fijo en un mes promedio (los semanales, 52 semanas / 12 meses). */
export const montoMensual = (f: Pick<GastoFijo, "frecuencia" | "monto">) => round2(esSemanal(f) ? f.monto * SEMANAS_MES : f.monto);

/** Fechas del mes en que toca un fijo semanal. */
export function fechasSemanales(f: Pick<GastoFijo, "dia">, month: string): ISODate[] {
  const primero = `${month}-01`;
  const objetivo = f.dia % 7; // 7 (domingo) → 0, como getUTCDay
  let d = addDays(primero, (objetivo - weekday(primero) + 7) % 7);
  const out: ISODate[] = [];
  while (d.startsWith(month)) {
    out.push(d);
    d = addDays(d, 7);
  }
  return out;
}

/** ¿El gasto fijo aplica en ese mes? */
export const aplica = (f: GastoFijo, month: string) => !f.desde || f.desde <= month;

export type EstadoFijo = "pagado" | "vencido" | "hoy" | "proximo";

export interface FijoDelMes {
  /** Identifica cada vez que toca el fijo (los semanales tocan varias veces en el mes). */
  clave: string;
  fijo: GastoFijo;
  fecha: ISODate;
  estado: EstadoFijo;
  pago: Transaction | null; // el movimiento que lo pagó, si existe
  credito: boolean; // se paga con tarjeta de crédito (no sale de tu dinero)
}

/** Gastos fijos de un mes con su estado, según los movimientos registrados de ese mes. */
/**
 * Gastos e ingresos fijos de un mes con su estado, según los movimientos registrados de ese mes. Un fijo
 * semanal aparece una vez por semana: su primer movimiento del mes paga la primera semana, el segundo la
 * segunda, etc.
 */
export function fijosDelMes(fijos: GastoFijo[], txMes: Transaction[], month: string, today: ISODate, cards: Card[]): FijoDelMes[] {
  return fijos
    .filter((f) => aplica(f, month))
    .flatMap((fijo) => {
      const fechas = esSemanal(fijo) ? fechasSemanales(fijo, month) : [fechaFijo(fijo, month)];
      const pagos = txMes.filter((t) => t.fijoId === fijo.id).sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora ?? "").localeCompare(b.hora ?? ""));
      const credito = fijo.tipo !== "ingreso" && esCredito(cards.find((c) => c.id === fijo.metodo));
      return fechas.map((fecha, k) => {
        const pago = pagos[k] ?? null;
        const estado: EstadoFijo = pago ? "pagado" : fecha < today ? "vencido" : fecha === today ? "hoy" : "proximo";
        return { clave: `${fijo.id}:${fecha}`, fijo, fecha, estado, pago, credito };
      });
    })
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export const esIngresoFijo = (x: Pick<FijoDelMes, "fijo">) => x.fijo.tipo === "ingreso";

/** Total por pagar de los gastos fijos de un mes (opcionalmente solo los que salen de tu dinero: débito o efectivo). */
export function porPagar(lista: FijoDelMes[], soloDebito = false): number {
  return round2(lista.filter((x) => !esIngresoFijo(x) && x.estado !== "pagado" && (!soloDebito || !x.credito)).reduce((s, x) => s + x.fijo.monto, 0));
}

/** Total por cobrar de los ingresos fijos de un mes. */
export function porCobrar(lista: FijoDelMes[]): number {
  return round2(lista.filter((x) => esIngresoFijo(x) && x.estado !== "pagado").reduce((s, x) => s + x.fijo.monto, 0));
}
