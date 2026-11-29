import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ahorrado, apartadoEnMes, capacidadAhorro, fondoEmergencia, gastoVariableMes, promedioVariable, repartir } from "../lib/ahorro";
import { validateValue } from "../lib/validate";
import { EMPTY_DB, type Apartado, type DB, type Transaction } from "../lib/types";

const hoy = "2026-11-28";
const db: DB = {
  ...EMPTY_DB,
  cards: [
    { id: "d1", tipo: "debito", banco: "BBVA", nombre: "Nómina", diaCorte: 0, statements: [] },
    { id: "c1", banco: "Santander", nombre: "LikeU", diaCorte: 4, statements: [{ fechaCorte: "2026-11-04", fechaLimite: "2026-11-24", saldoTotal: 9000, pagoNoIntereses: 3000 }] },
    { id: "c2", banco: "Mercado Pago", nombre: "Crédito", diaCorte: 27, statements: [{ fechaCorte: "2026-11-27", fechaLimite: "2026-12-07", saldoTotal: 2000, pagoNoIntereses: 0 }] },
  ],
  msi: [{ id: "m1", cardId: "c2", descripcion: "Tele", fechaOperacion: "2026-10-10", montoOriginal: 1200, pagoMensual: 300, totalPagos: 4, primerCorte: "2026-10-27" }],
  plan: { cardId: "c1", inicio: "2026-11-09", semanal: [{ desde: "2026-11-09", monto: 600 }], extras: [], comprasEstimadas: 0 },
  loans: [{ id: "l1", nombre: "Préstamo", banco: "Banco", montoOriginal: 12000, tasaAnual: 0, plazoMeses: 12, primerPago: "2026-06-01", pagosHechos: 5 }],
  fijos: [
    { id: "s1", tipo: "ingreso", nombre: "Sueldo 1ª quincena", monto: 10000, dia: 15, categoria: "Sueldo", metodo: "d1" },
    { id: "s2", tipo: "ingreso", nombre: "Sueldo 2ª quincena", monto: 10000, dia: 30, categoria: "Sueldo", metodo: "d1" },
    { id: "f1", nombre: "Renta", monto: 7000, dia: 1, categoria: "Renta", metodo: "d1" },
    { id: "f2", nombre: "Netflix", monto: 300, dia: 5, categoria: "Suscripciones", metodo: "c2" },
    { id: "f3", nombre: "Gimnasio 2027", monto: 500, dia: 5, categoria: "Gimnasio", desde: "2027-01" },
  ],
};

describe("lo que puedes ahorrar", () => {
  const compras: Record<string, Transaction[]> = { c2: [{ id: "x", fecha: "2026-11-28", tipo: "gasto", monto: 200, categoria: "Comidas fuera", metodo: "c2" }] };
  const c = capacidadAhorro(db, hoy, compras, 4000);

  it("suma los ingresos fijos (dos quincenas = sueldo del mes)", () => {
    assert.equal(c.ingresosTotal, 20000);
  });

  it("resta los fijos con débito; los de crédito ya van en el pago de la tarjeta y los futuros no cuentan", () => {
    assert.equal(c.fijosTotal, 7000);
    assert.equal(c.fijosCredito, 300);
  });

  it("toma el plan de abonos semanal (× 52/12) o el próximo pago de cada tarjeta", () => {
    assert.equal(c.tarjetas.find((t) => t.id === "c1")?.monto, 2600); // 600 × 4.33
    assert.equal(c.tarjetas.find((t) => t.id === "c2")?.monto, 500); // MSI 300 + compras 200
    assert.equal(c.tarjetasTotal, 3100);
  });

  it("resta la mensualidad de los créditos vigentes", () => {
    assert.equal(c.creditosTotal, 1000);
  });

  it("resta el día a día y deja lo que puedes ahorrar", () => {
    assert.equal(c.variableFuente, "promedio");
    assert.equal(c.despuesDeCompromisos, 8900); // 20000 − 7000 − 3100 − 1000
    assert.equal(c.puedes, 4900);
    assert.equal(c.gastoMensual, 15100);
    const manual = capacidadAhorro({ ...db, settings: { ...db.settings, gastoVariable: 6000 } }, hoy, compras, 4000);
    assert.equal(manual.variableFuente, "manual");
    assert.equal(manual.puedes, 2900);
  });

  it("un sueldo semanal cuenta lo de un mes promedio", () => {
    const semanal = capacidadAhorro({ ...db, fijos: [{ id: "w", tipo: "ingreso", frecuencia: "semanal", nombre: "Sueldo semanal", monto: 4500, dia: 5, categoria: "Sueldo", metodo: "d1" }] }, hoy, {}, 0);
    assert.equal(semanal.ingresosTotal, 19500); // 4,500 × 52 / 12
    assert.match(semanal.ingresos[0].detalle ?? "", /cada viernes/);
  });

  it("el día a día solo cuenta débito y efectivo, sin fijos, pagos de tarjeta ni transferencias", () => {
    const txs: Transaction[] = [
      { id: "1", fecha: "2026-10-02", tipo: "gasto", monto: 100, categoria: "Comida", metodo: "d1" },
      { id: "2", fecha: "2026-10-03", tipo: "gasto", monto: 50, categoria: "Transporte" },
      { id: "3", fecha: "2026-10-04", tipo: "gasto", monto: 999, categoria: "Comida", metodo: "c1" },
      { id: "4", fecha: "2026-10-05", tipo: "gasto", monto: 7000, categoria: "Renta", metodo: "d1", fijoId: "f1" },
      { id: "5", fecha: "2026-10-06", tipo: "gasto", monto: 3000, categoria: "Pago de tarjeta", metodo: "d1", tarjetaId: "c1" },
      { id: "6", fecha: "2026-10-07", tipo: "transferencia", monto: 500, categoria: "Transferencia", metodo: "d1" },
    ];
    assert.equal(gastoVariableMes(txs, db.cards), 150);
    assert.equal(promedioVariable([txs, [], txs], db.cards), 150); // los meses sin movimientos no bajan el promedio
    assert.equal(promedioVariable([[], []], db.cards), null);
  });
});

const ap = (id: string, x: Partial<Apartado> = {}, ya = 0): Apartado => ({ id, nombre: id, movimientos: ya ? [{ id: id + "m", fecha: "2026-10-01", monto: ya }] : [], ...x });

describe("apartados", () => {
  it("lleva lo ahorrado con lo que metes y sacas", () => {
    const a: Apartado = { id: "a", nombre: "Viaje", movimientos: [{ id: "0", fecha: "2026-11-01", monto: 1000, inicial: true }, { id: "2", fecha: "2026-11-02", monto: 500 }, { id: "3", fecha: "2026-11-20", monto: -200 }] };
    assert.equal(ahorrado(a), 1300);
    assert.equal(apartadoEnMes([a], "2026-11"), 300);
  });

  it("primero cubre las metas con fecha y lo que sobra lo reparte entre las demás", () => {
    // viaje: faltan 6,000 en ~6 meses → 1,000 al mes; el resto (2,000) entre emergencia y libre
    const r = repartir([ap("viaje", { meta: 6000, fecha: "2027-05-28" }), ap("emergencia", { meta: 30000 }), ap("libre")], 3000, hoy);
    const s = Object.fromEntries(r.filas.map((f) => [f.apartado.id, f.sugerido]));
    assert.deepEqual(s, { viaje: 1000, emergencia: 1000, libre: 1000 });
    assert.ok(r.alcanza);
    assert.equal(r.libre, 0);
    assert.equal(r.filas[0].llegas, "2027-04-28"); // 6 aportaciones: nov a abr, antes de la fecha
  });

  it("si no alcanza, reparte en proporción y avisa", () => {
    const r = repartir([ap("a", { meta: 6000, fecha: "2027-05-28" }), ap("b", { meta: 2000, fecha: "2027-01-28" })], 1000, hoy);
    assert.equal(r.alcanza, false);
    assert.equal(r.necesarioTotal, 2000); // 1,000 + 1,000
    assert.deepEqual(r.filas.map((f) => f.sugerido), [500, 500]);
    assert.equal(r.filas[0].llegas, "2027-10-28"); // a 500 al mes son 12 aportaciones (nov a oct)
  });

  it("no da más de lo que le falta a una meta y pasa el resto a las otras", () => {
    const r = repartir([ap("casi", { meta: 1000 }, 800), ap("otra")], 1000, hoy);
    assert.deepEqual(r.filas.map((f) => f.sugerido), [200, 800]);
    const sinOtra = repartir([ap("casi", { meta: 1000 }, 800), ap("lista", { meta: 500 }, 500)], 1000, hoy);
    assert.deepEqual(sinOtra.filas.map((f) => f.sugerido), [200, 0]);
    assert.equal(sinOtra.filas[1].completo, true);
    assert.equal(sinOtra.libre, 800);
  });

  it("lo sugerido del mes no cambia mientras vas apartando (y no avisa por centavos)", () => {
    const viaje: Apartado = { id: "v", nombre: "Viaje", meta: 10000, fecha: "2027-05-28", movimientos: [{ id: "1", fecha: "2026-11-02", monto: 1667 }] };
    const r = repartir([viaje], 5000, hoy);
    assert.equal(r.filas[0].necesario, 1666.67); // 10,000 / 6 con lo que había al empezar el mes
    assert.equal(r.filas[0].sugerido, 1667);
    assert.equal(r.filas[0].ahorrado, 1667);
    assert.equal(r.filas[0].falta, 8333);
    assert.equal(r.filas[0].llegas, "2027-04-28");
  });

  it("un apartado que empieza en otro mes no toma dinero de este mes", () => {
    // enganche: 6,000 de marzo a agosto 2027; este mes todo lo que puedes va al libre
    const r = repartir([ap("enganche", { meta: 6000, inicio: "2027-03-01", fecha: "2027-08-01" }), ap("libre")], 3000, hoy);
    const [enganche, libre] = r.filas;
    assert.equal(enganche.empieza, "2027-03-01");
    assert.equal(enganche.sugerido, 0);
    assert.equal(enganche.necesario, 1200); // 6,000 / 5 aportaciones (mar–jul, antes del 1 de agosto)
    assert.equal(enganche.llegas, "2027-07-01");
    assert.equal(libre.sugerido, 3000);
    assert.ok(r.alcanza);
    // si empieza este mes, ya cuenta como activo
    const ya = repartir([ap("x", { meta: 600, inicio: "2026-11-30", fecha: "2027-05-28" })], 3000, hoy);
    assert.equal(ya.filas[0].empieza, null);
    assert.equal(ya.filas[0].sugerido, 100);
  });

  it("si no puedes ahorrar nada, no sugiere apartar", () => {
    const r = repartir([ap("a", { meta: 1000, fecha: "2027-01-28" }), ap("b")], -500, hoy);
    assert.deepEqual(r.filas.map((f) => f.sugerido), [0, 0]);
    assert.equal(r.alcanza, false);
  });

  it("fondo de emergencia de 3 meses de gastos", () => {
    assert.equal(fondoEmergencia(15100), 45300);
  });

  it("valida los apartados que se guardan", () => {
    assert.ok(validateValue("apartados", [ap("a", { meta: 1000, fecha: "2027-01-01", color: "verde" }, 100)]));
    assert.ok(!validateValue("apartados", [{ ...ap("a"), nombre: "  " }]));
    assert.ok(!validateValue("apartados", [{ ...ap("a"), meta: 0 }]));
    assert.ok(!validateValue("apartados", [{ ...ap("a"), movimientos: [{ id: "1", fecha: "2026-11-01", monto: 0 }] }]));
    assert.ok(!validateValue("apartados", [{ id: "a", nombre: "x" }]));
    assert.ok(validateValue("apartados", [ap("a", { inicio: "2027-01-01", fecha: "2027-06-01" })]));
    assert.ok(!validateValue("apartados", [ap("a", { inicio: "2027-06-02", fecha: "2027-06-01" })]));
    assert.ok(!validateValue("apartados", [{ ...ap("a"), movimientos: [{ id: "1", fecha: "2026-11-01", monto: 5, inicial: "sí" }] }]));
  });
});
