import { addMonths, daysBetween, isISO } from "./dates";
import { round2 } from "./money";
import { normalizeStatement, type ParsedStatement } from "./statement";

/**
 * Estado de cuenta de la tarjeta de crédito de Mercado Pago (PDF con texto, se lee sin OCR).
 *
 * Datos que usa: «Fecha de corte / Fecha límite de pago» (meses con nombre completo, el año sale de
 * «Fecha: 28 noviembre 2026»), «Total a pagar del periodo» (negativo = saldo a favor), «Saldo utilizado»
 * (deuda total con MSI), «Línea de crédito», «Pago mínimo» y la tabla «Saldo a meses con o sin intereses»
 * (monto total, tasa, «k de n», monto mensual, saldo restante). La fecha de compra de cada MSI sale de la
 * lista de movimientos («03/09  Compra en …  3 de 4  $ 137.00»).
 */

const MESES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12,
};
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const iso = (y: number, m: number, d: number) => {
  const s = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isISO(s) ? s : null;
};
/** «- $ 1,234.56» → -1234.56 (el signo puede ir antes del $). */
const MONTO = /(-)?\s*\$\s*(\d[\d,]*\.\d{2})/;
const monto = (s: string): number | null => {
  const m = s.match(MONTO);
  return m ? round2((m[1] ? -1 : 1) * Number(m[2].replace(/,/g, ""))) : null;
};
/** Todas las fechas «27 noviembre» de un texto, en orden. */
const diasMes = (s: string) =>
  [...plain(s).matchAll(/(\d{1,2})\s+(?:de\s+)?([a-z]{3,10})/g)].map((m) => ({ d: Number(m[1]), mes: MESES[m[2]] })).filter((x) => x.mes && x.d >= 1 && x.d <= 31);

export function esMercadoPago(paginas: string[]): boolean {
  const t = plain(paginas.join("\n"));
  return /mercado ?pago|mercado lending/.test(t) && /fecha de corte/.test(t);
}

export interface MsiLeido {
  descripcion: string;
  fechaOperacion: string;
  montoOriginal: number;
  saldoPendiente: number;
  pagoRequerido: number;
  pagoActual: number;
  totalPagos: number;
  terminacionTarjeta: null;
}

function construir(paginas: string[]) {
  const lineas = paginas.flatMap((p) => p.split(/\r?\n/)).map((l) => l.trim()).filter(Boolean);
  const pl = lineas.map(plain);
  const advertencias: string[] = [];
  const indice = (re: RegExp) => pl.findIndex((l) => re.test(l));
  /**
   * Monto que sigue a una etiqueta: el primer renglón donde la etiqueta trae monto (los títulos y el
   * glosario la repiten sin cifra); si ninguno lo trae, el renglón siguiente a la primera aparición.
   */
  const tras = (re: RegExp) => {
    let primera = -1;
    for (let i = 0; i < pl.length; i++) {
      const m = pl[i].match(re);
      if (!m) continue;
      if (primera < 0) primera = i;
      const v = monto(lineas[i].slice((m.index ?? 0) + m[0].length));
      if (v !== null) return v;
    }
    return primera >= 0 ? monto(lineas[primera + 1] ?? "") : null;
  };

  // --- fechas (el año sale de la fecha del documento)
  const iDoc = indice(/^fecha:\s*\d{1,2}\s+[a-z]+\s+\d{4}/);
  const doc = iDoc >= 0 ? pl[iDoc].match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/) : null;
  const anioDoc = doc ? Number(doc[3]) : null;
  const mesDoc = doc ? MESES[doc[2]] : null;

  let fechaCorte: string | null = null;
  let fechaLimite: string | null = null;
  const iFechas = indice(/fecha de corte.*fecha l.mite de pago/);
  if (iFechas >= 0 && anioDoc && mesDoc) {
    // «27 noviembre  7 diciembre  28 octubre - 27 noviembre»: corte, límite y periodo
    const fs = diasMes(lineas[iFechas + 1] ?? "");
    if (fs.length >= 2) {
      const yCorte = fs[0].mes > mesDoc ? anioDoc - 1 : anioDoc;
      fechaCorte = iso(yCorte, fs[0].mes, fs[0].d);
      fechaLimite = iso(fs[1].mes < fs[0].mes ? yCorte + 1 : yCorte, fs[1].mes, fs[1].d);
    }
  }

  // --- montos
  const totalPeriodo = tras(/total a pagar del periodo/);
  const pagoNoGenerar = tras(/pago para no generar intereses/);
  // lo que hay que pagar: el total del periodo (si es negativo es saldo a favor y no se paga nada)
  const pagoNoIntereses = totalPeriodo !== null ? Math.max(0, totalPeriodo) : pagoNoGenerar !== null ? Math.max(0, pagoNoGenerar) : null;
  const iMin = pl.findIndex((l) => /^pago minimo\b/.test(l) && !l.includes("+"));
  const pagoMinimo = iMin >= 0 ? monto(lineas[iMin]) : null;
  const limiteCredito = tras(/linea de credito/);
  const disponible = tras(/limite disponible/);
  let saldoTotal = tras(/saldo utilizado/);
  if (saldoTotal === null && limiteCredito !== null && disponible !== null) {
    saldoTotal = round2(limiteCredito - disponible);
    advertencias.push(`El saldo utilizado no se leyó; se calculó como línea de crédito − límite disponible (${saldoTotal}).`);
  }
  if (saldoTotal !== null && saldoTotal < 0) saldoTotal = 0;
  const saldoPeriodo = tras(/saldo total del periodo/); // negativo = saldo a favor

  // --- meses sin intereses: tabla «Saldo a meses con o sin intereses»
  const msi: MsiLeido[] = [];
  const iTabla = indice(/saldo a meses con o sin intereses/);
  const FILA = /^(.+?)\s+\$\s*([\d,]+\.\d{2})\s+(\d+(?:\.\d+)?)\s*%\s+(\d{1,2})\s+de\s+(\d{1,2})\s+\$\s*([\d,]+\.\d{2})\s+\$\s*([\d,]+\.\d{2})/i;
  const n = (s: string) => Number(s.replace(/,/g, ""));
  for (let i = iTabla >= 0 ? iTabla + 1 : lineas.length; i < lineas.length; i++) {
    if (/saldo a meses de este periodo/.test(pl[i])) break;
    const m = lineas[i].match(FILA);
    if (!m) continue;
    const [, desc, total, tasa, k, nn, mensual, saldo] = m;
    const fila = { descripcion: desc.replace(/\s+/g, " ").trim(), montoOriginal: n(total), tasa: Number(tasa), pagoActual: Number(k), totalPagos: Number(nn), pagoRequerido: n(mensual), saldoPendiente: n(saldo) };
    if (fila.pagoActual < 1 || fila.pagoActual > fila.totalPagos) {
      advertencias.push(`El número de pago de «${fila.descripcion}» no es válido (${k} de ${nn}).`);
      continue;
    }
    if (fila.tasa > 0) advertencias.push(`«${fila.descripcion}» es a meses CON intereses (${fila.tasa}% anual); se registra igual, revisa sus mensualidades.`);
    // verificación aritmética: monto ÷ plazo ≈ mensualidad y saldo restante = mensualidades que faltan × mensualidad
    const cuadraMensual = Math.abs(fila.montoOriginal / fila.totalPagos - fila.pagoRequerido) <= 0.5;
    const cuadraSaldo = Math.abs((fila.totalPagos - fila.pagoActual) * fila.pagoRequerido - fila.saldoPendiente) <= 1;
    if (fila.tasa === 0 && (!cuadraMensual || !cuadraSaldo)) {
      advertencias.push(`«${fila.descripcion}»: el monto, la mensualidad y el saldo restante no cuadran entre sí; revísalo.`);
    }

    // fecha de compra: el movimiento «dd/mm  Compra en <desc>  k de n  $ mensualidad»
    let fechaOperacion: string | null = null;
    if (fechaCorte) {
      const aprox = addMonths(fechaCorte, -fila.pagoActual);
      const d = plain(fila.descripcion);
      for (let j = 0; j < lineas.length && !fechaOperacion; j++) {
        const mv = pl[j].match(/^(\d{1,2})\/(\d{1,2})\s+(?:compra en\s+)?(.+?)\s+(\d{1,2})\s+de\s+(\d{1,2})\s+\$\s*([\d,]+\.\d{2})/);
        if (!mv || !mv[3].includes(d) || Number(mv[4]) !== fila.pagoActual || Number(mv[5]) !== fila.totalPagos || Math.abs(n(mv[6]) - fila.pagoRequerido) > 0.01) continue;
        // el año que deja la fecha más cerca de «corte − k meses»
        const y = Number(fechaCorte.slice(0, 4));
        const opciones = [y, y - 1, y - 2].map((yy) => iso(yy, Number(mv[2]), Number(mv[1]))).filter((x): x is string => !!x);
        fechaOperacion = opciones.sort((a, b) => Math.abs(daysBetween(aprox, a)) - Math.abs(daysBetween(aprox, b)))[0] ?? null;
      }
      if (!fechaOperacion) {
        fechaOperacion = aprox;
        advertencias.push(`No encontré la fecha de compra de «${fila.descripcion}»; se puso ${aprox} aproximada.`);
      }
    }
    if (!fechaOperacion) continue;
    msi.push({ descripcion: fila.descripcion, fechaOperacion, montoOriginal: fila.montoOriginal, saldoPendiente: fila.saldoPendiente, pagoRequerido: fila.pagoRequerido, pagoActual: fila.pagoActual, totalPagos: fila.totalPagos, terminacionTarjeta: null });
  }

  // control cruzado: lo que falta de los MSI = saldo utilizado − saldo del periodo (que ya incluye la mensualidad de este mes)
  if (msi.length && saldoTotal !== null && saldoPeriodo !== null) {
    const suma = round2(msi.reduce((s, x) => s + x.saldoPendiente, 0));
    const esperado = round2(saldoTotal - saldoPeriodo);
    if (Math.abs(esperado - suma) > 1) {
      advertencias.push(`La suma de saldos restantes de meses leída (${suma}) no coincide con la del estado de cuenta (${esperado}); revisa la tabla de meses.`);
    }
  }
  if (totalPeriodo !== null && totalPeriodo < 0) advertencias.push(`Tienes saldo a favor de ${Math.abs(totalPeriodo).toFixed(2)}: no necesitas pagar este corte.`);

  const faltan: string[] = [];
  if (!fechaCorte) faltan.push("fecha de corte");
  if (!fechaLimite) faltan.push("fecha límite");
  if (pagoNoIntereses === null) faltan.push("total a pagar del periodo");
  if (saldoTotal === null) faltan.push("saldo utilizado");

  return {
    input: { banco: "Mercado Pago", nombreTarjeta: "Tarjeta de crédito", terminacion: null, fechaCorte, fechaLimite, saldoTotal, pagoNoIntereses, pagoMinimo, limiteCredito, msi, advertencias },
    faltan,
  };
}

/** Lee el estado de cuenta de Mercado Pago; devuelve lo leído y qué datos no se pudieron identificar. */
export function analizarMercadoPago(paginas: string[]): { statement: ParsedStatement | null; faltan: string[] } {
  const { input, faltan } = construir(paginas);
  try {
    return { statement: normalizeStatement(input), faltan };
  } catch {
    return { statement: null, faltan: faltan.length ? faltan : ["datos principales"] };
  }
}
