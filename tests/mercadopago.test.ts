import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agruparRenglones } from "../lib/pdf-text";
import { analizarMercadoPago, esMercadoPago } from "../lib/statement-mercadopago";

// Estado de cuenta INVENTADO con el mismo formato que el de Mercado Pago (ningún dato real).
const pagina1 = `Fecha: 4 enero 2027
Número de cuenta: 000000000
Hola, Persona de Prueba
Fecha de corte  Fecha límite de pago  Período
27 diciembre  6 enero  28 noviembre - 27 diciembre
Total a pagar del periodo  $ 3,250.40
Pago mínimo  $ 412.00
Pago mínimo + meses sin intereses  $ 1,512.00
Conoce el uso de tu línea de crédito
Línea de crédito  $ 20,000.00
Límite disponible  $ 11,349.60`;
const pagina2 = `Resumen de movimientos
Saldo total del periodo  $ 3,250.40`;
const pagina3 = `Movimientos
15/11  Compra en MERPAGO*TIENDAUNO  2 de 6  $ 1,000.00
20/12  Compra en MERPAGO*TIENDADOS  1 de 3  $ 100.00
22/12  Compra en SUPER EJEMPLO  $ 350.40`;
const pagina5 = `Saldo a meses con o sin intereses
Movimiento  Monto total  Tasa anual  Mes  Monto mensual  Saldo restante
MERPAGO*TIENDAUNO  $ 6,000.00  0%  2 de 6  $ 1,000.00  $ 4,000.00
MERPAGO*TIENDADOS  $ 300.00  0%  1 de 3  $ 100.00  $ 200.00
COMPRA CON INTERES  $ 1,200.00  45%  1 de 12  $ 100.00  $ 1,200.00
Saldo a meses de este periodo $ 1,200.00`;
const pagina6 = `Intereses efectivamente cargados  $ 0.00  Pago para no generar intereses  $ 3,250.40
Saldo utilizado  $ 8,650.40
Glosario
Línea de crédito: es el monto máximo…
Mercado Lending Blvd.`;
const paginas = [pagina1, pagina2, pagina3, pagina5, pagina6];

describe("estado de cuenta de Mercado Pago", () => {
  const { statement: s, faltan } = analizarMercadoPago(paginas);

  it("reconoce el formato", () => {
    assert.ok(esMercadoPago(paginas));
    assert.ok(!esMercadoPago(["Banco Santander  Fecha de corte 04-nov-2026"]));
    assert.deepEqual(faltan, []);
  });

  it("lee las fechas aunque el límite caiga en el año siguiente", () => {
    assert.equal(s?.fechaCorte, "2026-12-27"); // el documento es de enero 2027, el corte de diciembre 2026
    assert.equal(s?.fechaLimite, "2027-01-06");
  });

  it("lee los montos principales", () => {
    assert.equal(s?.banco, "Mercado Pago");
    assert.equal(s?.pagoNoIntereses, 3250.4);
    assert.equal(s?.pagoMinimo, 412); // no el «Pago mínimo + meses»
    assert.equal(s?.limiteCredito, 20000); // salta el título sin monto
    assert.equal(s?.saldoTotal, 8650.4);
    assert.equal(s?.terminacion, null); // nunca toma el número de cuenta
  });

  it("lee los meses con su número de pago y la fecha de compra (con año anterior si aplica)", () => {
    const uno = s!.msi.find((m) => m.descripcion === "MERPAGO*TIENDAUNO")!;
    assert.equal(uno.fechaOperacion, "2026-11-15");
    assert.equal(uno.pagoActual, 2);
    assert.equal(uno.totalPagos, 6);
    assert.equal(uno.pagoRequerido, 1000);
    assert.equal(uno.saldoPendiente, 4000);
    assert.equal(uno.primerCorte, "2026-11-27");
    assert.equal(s!.msi.find((m) => m.descripcion === "MERPAGO*TIENDADOS")!.fechaOperacion, "2026-12-20");
  });

  it("avisa de los meses CON intereses y de la fecha que no encontró", () => {
    assert.equal(s!.msi.length, 3);
    assert.ok(s!.advertencias.some((a) => a.includes("CON intereses")));
    assert.ok(s!.advertencias.some((a) => a.includes("COMPRA CON INTERES") && a.includes("aproximada")));
  });

  it("revisa que los saldos de meses cuadren con el saldo utilizado", () => {
    // 4,000 + 200 + 1,200 = 5,400 = 8,650.40 − 3,250.40: cuadra, sin aviso
    assert.ok(!s!.advertencias.some((a) => a.includes("no coincide")));
    const mal = analizarMercadoPago([pagina1, pagina2, pagina3, pagina5.replace("$ 4,000.00", "$ 3,000.00"), pagina6]);
    assert.ok(mal.statement!.advertencias.some((a) => a.includes("no cuadran") || a.includes("no coincide")));
  });

  it("un saldo a favor no se cobra", () => {
    const favor = analizarMercadoPago([pagina1.replace("Total a pagar del periodo  $ 3,250.40", "Total a pagar del periodo  - $ 50.00"), pagina2, pagina3, pagina5, pagina6]);
    assert.equal(favor.statement?.pagoNoIntereses, 0);
    assert.ok(favor.statement!.advertencias.some((a) => a.includes("saldo a favor")));
  });
});

describe("texto de un PDF digital", () => {
  it("junta las palabras en renglones de arriba abajo y de izquierda a derecha", () => {
    const texto = agruparRenglones([
      { str: "$ 1.00", x: 300, y: 500 },
      { str: "Pago mínimo", x: 50, y: 501 },
      { str: "Fecha de corte", x: 50, y: 700 },
      { str: " ", x: 0, y: 600 },
    ]);
    assert.equal(texto, "Fecha de corte\nPago mínimo  $ 1.00");
  });
});
