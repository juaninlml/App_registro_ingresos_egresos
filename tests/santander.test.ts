import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeStatement } from "../lib/statement-parse";

// Texto INVENTADO con la forma en que el OCR lee un estado de cuenta de Santander (ningún dato real).
const portada = `Santander
PERSONA DE PRUEBA
Calle Falsa 123
Haz de todo con tu app Santander`;

// Primera lectura: la fecha de corte sale ilegible y en el periodo se cuela una letra suelta.
const resumen1 = `Pagina 1de 8
TU PAGO REQUERIDO ESTE PERIODO
Periodo: A Del 5- Nov-2026 al 4-Dic- i 2026
Fecha de core Oise
Fecha limite de pago:' Jueves, 24-dic-2026
UNIQUE REWARDS GOLD ORO
Numero de tarjeta: 0000 0000 0000 1234 .
Pago para no generar intereses:? . $ 5,000.00
El pago para no generar intereses $5,600.00 Este periodo $0.00
Saldo deudor total." $ 9,500.00
Limite de credito: $ 30,000.00`;
const meses = `COMPRAS Y CARGOS DIFERIDOS A MESES SIN INTERESES
10-Sep-2026 TIENDA EJEMPLO 12M S/INT $ 6,000.00 $ 4,500.00 $ 500.00 03 DE 12`;
// Las notas aclaratorias repiten las etiquetas, pero sin datos.
const notas = `c) "Fecha de corte: Ultimo dia del periodo de facturacion en el que se
d) "Fecha limite de pago: Fecha limite para realizar el pago de la
11. "El saldo deudor total es la suma del pago para no generar intereses y el saldo pendiente a meses".`;
// Segunda lectura (otro modo del OCR) de la misma página: esta vez la fecha de corte sí se lee.
const resumen2 = `TU PAGO REQUERIDO ESTE PERIODO
| Il | mr Fecha de corte 04-dic-26
Pago minimo:' $ 350.00`;

describe("estado de cuenta de Santander (OCR)", () => {
  it("toma el corte del periodo aunque el OCR meta una letra suelta antes del año", () => {
    const { statement: s, faltan } = analyzeStatement([portada, resumen1, meses, notas]);
    assert.deepEqual(faltan, []);
    assert.equal(s?.fechaCorte, "2026-12-04");
    assert.equal(s?.fechaLimite, "2026-12-24");
    assert.equal(s?.pagoNoIntereses, 5000);
    assert.equal(s?.saldoTotal, 9500);
    assert.equal(s?.limiteCredito, 30000);
    assert.equal(s?.terminacion, "1234");
    assert.equal(s?.msi.length, 1);
    assert.deepEqual([s?.msi[0].pagoActual, s?.msi[0].totalPagos, s?.msi[0].pagoRequerido], [3, 12, 500]);
  });

  it("no se queda con la nota aclaratoria: busca el dato en todas las lecturas", () => {
    // sin el periodo, el corte solo está en la segunda lectura, después de las notas
    const sinPeriodo = resumen1.replace(/^Periodo.*$/m, "");
    const { statement: s, faltan } = analyzeStatement([portada, sinPeriodo, meses, notas, resumen2]);
    assert.deepEqual(faltan, []);
    assert.equal(s?.fechaCorte, "2026-12-04");
    assert.equal(s?.pagoMinimo, 350);
  });

  it("sin fecha de corte legible en ningún lado, avisa qué falta", () => {
    const sinPeriodo = resumen1.replace(/^Periodo.*$/m, "");
    const { statement, faltan } = analyzeStatement([portada, sinPeriodo, meses, notas]);
    assert.equal(statement, null);
    assert.ok(faltan.includes("fecha de corte"));
  });
});
