import { addMonthKey, addMonths, monthKey, monthsDiff } from "./dates";
import { esCredito, esDebito } from "./cuentas";
import { SEMANAS_MES, aplica, cuandoFijo, montoMensual } from "./fijos";
import { latestStatement, proximoPago } from "./finance";
import { loanSummary } from "./loan";
import { planDe } from "./plan";
import { mxn, round2 } from "./money";
import { PAGO_TARJETA, type Apartado, type Card, type DB, type ISODate, type Transaction } from "./types";

/**
 * Ahorro «con lo que puedes, no con lo que quieres»: a tus ingresos fijos se les restan los gastos fijos,
 * lo que pagas a tus tarjetas y créditos y lo que se va en el día a día. Lo que queda es lo que realmente
 * puedes apartar cada mes, y se reparte entre tus apartados (metas).
 */

export { SEMANAS_MES };

export interface Renglon {
  id: string;
  nombre: string;
  monto: number;
  detalle?: string;
}

export interface Capacidad {
  ingresos: Renglon[];
  ingresosTotal: number;
  fijos: Renglon[]; // gastos fijos que salen de tu dinero (débito o efectivo)
  fijosTotal: number;
  /** Gastos fijos con tarjeta de crédito: no se restan aparte porque ya van en el pago de la tarjeta. */
  fijosCredito: number;
  tarjetas: Renglon[];
  tarjetasTotal: number;
  creditos: Renglon[];
  creditosTotal: number;
  variable: number; // día a día (comida, transporte, salidas…)
  variableFuente: "manual" | "promedio" | "ninguno";
  /** Ingresos − fijos − tarjetas − créditos (antes del día a día). */
  despuesDeCompromisos: number;
  /** Lo que puedes ahorrar al mes (puede ser negativo: no alcanza). */
  puedes: number;
  /** Gasto mensual sin el ahorro: base para el fondo de emergencia. */
  gastoMensual: number;
}

/** Abono semanal del plan vigente esta semana (0 si no hay). */
function abonoSemanal(db: DB, cardId: string, today: ISODate): number {
  const plan = planDe(db.plan, cardId);
  if (!plan) return 0;
  let monto = 0;
  let desde = "";
  for (const s of plan.semanal) {
    if (s.desde <= today && s.desde >= desde) {
      monto = s.monto;
      desde = s.desde;
    }
  }
  // si el plan aún no empieza, el primer monto
  if (!desde && plan.semanal.length) monto = [...plan.semanal].sort((a, b) => a.desde.localeCompare(b.desde))[0].monto;
  return monto;
}

/** Cuánto se va al mes en cada tarjeta de crédito: el plan de abonos si lo tiene, si no su próximo pago. */
export function pagoMensualTarjeta(card: Card, db: DB, comprasPeriodo: Transaction[], today: ISODate): Renglon | null {
  const nombre = `${card.banco} ${card.nombre}`.trim();
  const semanal = abonoSemanal(db, card.id, today);
  if (semanal > 0) return { id: card.id, nombre, monto: round2(semanal * SEMANAS_MES), detalle: `Plan de abonos: ${mxn(semanal)} por semana` };
  const st = latestStatement(card);
  if (!st) return null;
  const p = proximoPago(card, db.msi, comprasPeriodo, st);
  if (p.total <= 0) return null;
  return { id: card.id, nombre, monto: p.total, detalle: "Próximo pago: meses sin intereses + compras" };
}

/**
 * Gasto del día a día de un mes: lo que pagaste con débito o efectivo que no es un gasto fijo, ni un pago
 * de tarjeta, ni una transferencia (las compras con crédito ya cuentan en el pago de la tarjeta).
 */
export function gastoVariableMes(txs: Transaction[], cards: Card[]): number {
  return round2(
    txs
      .filter((t) => t.tipo === "gasto" && t.categoria !== PAGO_TARJETA && !t.fijoId && !esCredito(cards.find((c) => c.id === t.metodo)))
      .reduce((s, t) => s + t.monto, 0),
  );
}

/** Promedio del día a día de los meses completos que tienen movimientos (null si ninguno tiene). */
export function promedioVariable(meses: Transaction[][], cards: Card[]): number | null {
  const conDatos = meses.filter((m) => m.length > 0);
  if (!conDatos.length) return null;
  return round2(conDatos.reduce((s, m) => s + gastoVariableMes(m, cards), 0) / conDatos.length);
}

/** Los meses completos anteriores que se usan para el promedio del día a día. */
export const mesesPromedio = (today: ISODate, n = 3) => Array.from({ length: n }, (_, i) => addMonthKey(monthKey(today), -(i + 1)));

/** Cuánto puedes ahorrar cada mes. `compras`: compras con cada tarjeta de crédito desde su último corte. */
export function capacidadAhorro(db: DB, today: ISODate, compras: Record<string, Transaction[]>, promedio: number | null): Capacidad {
  const mes = monthKey(today);
  const vigentes = db.fijos.filter((f) => aplica(f, mes));

  // los semanales cuentan lo de un mes promedio (52 semanas / 12 meses)
  const renglon = (f: (typeof vigentes)[number]): Renglon => ({ id: f.id, nombre: f.nombre, monto: montoMensual(f), detalle: f.frecuencia === "semanal" ? `${mxn(f.monto)} ${cuandoFijo(f).toLowerCase()}` : cuandoFijo(f) });
  const ingresos: Renglon[] = vigentes.filter((f) => f.tipo === "ingreso").map(renglon);
  const gastos = vigentes.filter((f) => f.tipo !== "ingreso");
  const conCredito = (f: (typeof gastos)[number]) => esCredito(db.cards.find((c) => c.id === f.metodo));
  const fijos: Renglon[] = gastos.filter((f) => !conCredito(f)).map(renglon);
  const fijosCredito = round2(gastos.filter(conCredito).reduce((s, f) => s + montoMensual(f), 0));

  const tarjetas = db.cards.filter((c) => !esDebito(c)).map((c) => pagoMensualTarjeta(c, db, compras[c.id] ?? [], today)).filter((r): r is Renglon => !!r);
  const creditos: Renglon[] = db.loans
    .map((l) => ({ l, s: loanSummary(l) }))
    .filter((x) => x.s.proximo)
    .map(({ l, s }) => ({ id: l.id, nombre: l.nombre, monto: s.pago, detalle: l.banco }));

  const suma = (rs: Renglon[]) => round2(rs.reduce((s, r) => s + r.monto, 0));
  const ingresosTotal = suma(ingresos);
  const fijosTotal = suma(fijos);
  const tarjetasTotal = suma(tarjetas);
  const creditosTotal = suma(creditos);
  const manual = db.settings.gastoVariable;
  const variable = manual !== undefined ? manual : promedio ?? 0;
  const variableFuente = manual !== undefined ? "manual" : promedio !== null ? "promedio" : "ninguno";
  const despuesDeCompromisos = round2(ingresosTotal - fijosTotal - tarjetasTotal - creditosTotal);
  return {
    ingresos, ingresosTotal, fijos, fijosTotal, fijosCredito, tarjetas, tarjetasTotal, creditos, creditosTotal,
    variable, variableFuente, despuesDeCompromisos,
    puedes: round2(despuesDeCompromisos - variable),
    gastoMensual: round2(fijosTotal + tarjetasTotal + creditosTotal + variable),
  };
}

/* ------------------------------------ Apartados ------------------------------------ */

export const ahorrado = (a: Apartado) => round2(a.movimientos.reduce((s, m) => s + m.monto, 0));
export const totalApartado = (as: Apartado[]) => round2(as.reduce((s, a) => s + Math.max(0, ahorrado(a)), 0));

/** Lo que apartaste (neto) en un mes «YYYY-MM» entre todos tus apartados (sin lo que ya tenías al crearlos). */
export const apartadoEnMes = (as: Apartado[], mes: string) =>
  round2(as.flatMap((a) => a.movimientos).filter((m) => !m.inicial && m.fecha.startsWith(mes)).reduce((s, m) => s + m.monto, 0));

/** Aportaciones mensuales que caben antes de una fecha, contando la de este mes (mínimo 1). */
export function mesesHasta(today: ISODate, fecha: ISODate): number {
  let n = monthsDiff(today, fecha);
  if (addMonths(today, n) > fecha) n--;
  return Math.max(1, n);
}

export interface Reparto {
  apartado: Apartado;
  ahorrado: number;
  falta: number | null; // null = sin meta
  necesario: number | null; // al mes para llegar a la fecha (solo con meta y fecha)
  sugerido: number; // lo que te toca apartar al mes con lo que puedes
  llegas: ISODate | null; // a ese ritmo, cuándo completas la meta
  completo: boolean;
  /** Empieza en un mes futuro: este mes no se le aparta nada. */
  empieza: ISODate | null;
}

export interface Resultado {
  filas: Reparto[];
  asignado: number;
  libre: number; // lo que puedes ahorrar que no quedó en ningún apartado
  alcanza: boolean; // ¿lo que puedes cubre lo que piden las metas con fecha?
  necesarioTotal: number;
}

const piso = (n: number) => Math.max(0, Math.floor(n));

/**
 * Reparte lo que puedes ahorrar al mes: primero lo que necesitan las metas con fecha (si no alcanza,
 * en proporción) y lo que sobra, por partes iguales entre las que no tienen fecha. El reparto se hace
 * con lo que tenía cada apartado al empezar el mes, así lo sugerido no cambia mientras vas apartando.
 */
export function repartir(apartados: Apartado[], puedes: number, today: ISODate): Resultado {
  const mes = monthKey(today);
  const base = apartados.map((a) => {
    const ah = ahorrado(a);
    const inicioMes = round2(ah - apartadoEnMes([a], mes));
    const faltaPlan = a.meta ? round2(Math.max(0, a.meta - inicioMes)) : null;
    // si empieza en un mes futuro, las aportaciones se cuentan desde ese día
    const empieza = a.inicio && monthKey(a.inicio) > mes ? a.inicio : null;
    const necesario = faltaPlan !== null && faltaPlan > 0 && a.fecha ? round2(faltaPlan / mesesHasta(empieza ?? today, a.fecha)) : null;
    const falta = a.meta ? round2(Math.max(0, a.meta - ah)) : null;
    return { apartado: a, ahorrado: ah, falta, faltaPlan, necesario, completo: falta === 0, empieza };
  });
  const activos = base.filter((x) => !x.empieza);
  const disponible = Math.max(0, puedes);
  const necesarioTotal = round2(activos.reduce((s, x) => s + (x.necesario ?? 0), 0));
  const alcanza = necesarioTotal <= disponible + 0.005;
  const factor = necesarioTotal > 0 ? Math.min(1, disponible / necesarioTotal) : 0;

  const sugerido = new Map<string, number>();
  for (const x of activos) {
    if (!x.necesario) continue;
    // si alcanza, se redondea hacia arriba (a pesos completos) para llegar a tiempo
    sugerido.set(x.apartado.id, factor >= 1 ? Math.min(Math.ceil(x.necesario), Math.ceil(x.faltaPlan!)) : piso(x.necesario * factor));
  }
  let resto = disponible - [...sugerido.values()].reduce((s, v) => s + v, 0);

  // lo que sobra: a las metas sin fecha (sin pasarse de lo que les falta), por partes iguales
  let abiertas = activos.filter((x) => x.faltaPlan !== 0 && !x.necesario);
  while (resto >= 1 && abiertas.length) {
    const parte = resto / abiertas.length;
    // las que se llenan con menos de una parte reciben solo lo que les falta; el resto se vuelve a repartir
    const llenas = abiertas.filter((x) => x.faltaPlan !== null && x.faltaPlan <= parte);
    if (!llenas.length) {
      for (const x of abiertas) sugerido.set(x.apartado.id, parte);
      resto = 0;
      break;
    }
    for (const x of llenas) {
      sugerido.set(x.apartado.id, Math.ceil(x.faltaPlan!));
      resto -= Math.ceil(x.faltaPlan!);
    }
    abiertas = abiertas.filter((x) => !llenas.includes(x));
  }

  const filas: Reparto[] = base.map(({ faltaPlan, ...x }) => {
    const s = piso(sugerido.get(x.apartado.id) ?? 0);
    // este mes (o el mes en que empieza) cuenta como la primera aportación
    const ritmo = x.empieza ? Math.ceil(x.necesario ?? 0) : s;
    const llegas = !x.completo && faltaPlan !== null && faltaPlan > 0 && ritmo > 0 ? addMonths(x.empieza ?? today, Math.ceil(faltaPlan / ritmo) - 1) : null;
    return { ...x, sugerido: s, llegas };
  });
  const asignado = filas.reduce((s, f) => s + f.sugerido, 0);
  return { filas, asignado, libre: round2(Math.max(0, disponible - asignado)), alcanza, necesarioTotal };
}

/** Meta del fondo de emergencia: 3 meses de gastos (redondeado a cientos). */
export const fondoEmergencia = (gastoMensual: number, meses = 3) => Math.ceil((gastoMensual * meses) / 100) * 100;
