import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPlan, conAbono, conPlan, inicioPlan, listaPlanes, planDe, sinPlan, sugerencias } from "../lib/plan";
import { validateValue } from "../lib/validate";
import type { Card, Msi, Payment, PlanConfig } from "../lib/types";

const santander: PlanConfig = { cardId: "c1", inicio: "2026-11-09", semanal: [{ desde: "2026-11-09", monto: 0 }, { desde: "2026-11-30", monto: 530 }], extras: [{ fecha: "2026-12-04", monto: 1000 }], comprasEstimadas: 0 };
const mercado: PlanConfig = { cardId: "c2", inicio: "2026-11-30", semanal: [{ desde: "2026-11-30", monto: 250 }], extras: [], comprasEstimadas: 0 };

describe("un plan por tarjeta", () => {
  it("guardar el plan de una tarjeta no borra el de otra", () => {
    const ambos = conPlan(santander, mercado); // el formato viejo (un solo plan) se convierte en lista
    assert.deepEqual(ambos.map((p) => p.cardId), ["c1", "c2"]);
    assert.equal(planDe(ambos, "c1")?.semanal[1].monto, 530);
    assert.equal(planDe(ambos, "c1")?.extras.length, 1);
    // actualizar el de Mercado Pago deja intacto el de Santander
    const otra = conPlan(ambos, { ...mercado, semanal: [{ desde: "2026-11-30", monto: 400 }] });
    assert.equal(planDe(otra, "c1"), santander);
    assert.equal(planDe(otra, "c2")?.semanal[0].monto, 400);
    assert.equal(otra.length, 2);
  });

  it("lee el formato viejo y quita el plan de una tarjeta borrada", () => {
    assert.deepEqual(listaPlanes(null), []);
    assert.deepEqual(listaPlanes(santander), [santander]);
    assert.deepEqual(sinPlan([santander, mercado], "c1"), [mercado]);
  });

  it("valida la lista de planes (y el formato viejo)", () => {
    assert.ok(validateValue("plan", null));
    assert.ok(validateValue("plan", santander));
    assert.ok(validateValue("plan", [santander, mercado]));
    assert.ok(!validateValue("plan", [santander, santander])); // dos planes para la misma tarjeta
    assert.ok(!validateValue("plan", [{ ...mercado, semanal: "x" }]));
  });
});

describe("abono semanal sugerido", () => {
  const card: Card = { id: "c1", banco: "Santander", nombre: "LikeU", diaCorte: 4, statements: [{ fechaCorte: "2026-11-04", fechaLimite: "2026-11-24", saldoTotal: 9000, pagoNoIntereses: 3000 }] };
  const msi: Msi[] = [{ id: "m1", cardId: "c1", descripcion: "Tele", fechaOperacion: "2026-09-10", montoOriginal: 6000, pagoMensual: 1000, totalPagos: 6, primerCorte: "2026-10-04" }];

  it("calcula el mínimo aunque esta semana tenga un pago que ya no se alcanza a cubrir", () => {
    // el pago del 24 nov cae en la semana en curso con 0 abonado: antes no había mínimo («—»)
    const plan: PlanConfig = { cardId: "c1", inicio: "2026-11-09", semanal: [{ desde: "2026-11-09", monto: 0 }], extras: [], comprasEstimadas: 0 };
    const s = sugerencias(plan, card, msi, [], "2026-11-28", 9000);
    // siguiente corte: 1,000 de MSI el 24 dic → 4 lunes (30 nov a 21 dic) de 250
    assert.equal(s.minimo, 250);
    assert.deepEqual(conAbono(plan, s.minimo!, "2026-11-28").semanal.at(-1), { desde: "2026-11-30", monto: s.minimo });
  });
});

describe("plan con un estado de cuenta nuevo", () => {
  // el plan se armó con el corte de noviembre; luego se sube el de diciembre (datos inventados)
  const nov = { fechaCorte: "2026-11-04", fechaLimite: "2026-11-24", saldoTotal: 9000, pagoNoIntereses: 3000 };
  const dic = { fechaCorte: "2026-12-04", fechaLimite: "2026-12-24", saldoTotal: 7000, pagoNoIntereses: 1500 };
  const card: Card = { id: "c1", banco: "Santander", nombre: "LikeU", diaCorte: 4, statements: [nov, dic] };
  const plan: PlanConfig = { cardId: "c1", inicio: "2026-11-09", semanal: [{ desde: "2026-11-09", monto: 500 }], extras: [], comprasEstimadas: 0 };
  const pago = (id: string, fecha: string, monto: number): Payment => ({ id, fecha, monto, destino: "card", targetId: "c1" });
  // abonos de noviembre (ya incluidos en el saldo de diciembre) y uno el sábado después del corte nuevo
  const pagos = [pago("a", "2026-11-10", 2000), pago("b", "2026-11-17", 1000), pago("c", "2026-12-05", 300)];

  it("la tabla empieza la semana después del último corte", () => {
    assert.equal(inicioPlan(plan, card), "2026-12-07");
    assert.equal(inicioPlan({ ...plan, inicio: "2027-01-04" }, card), "2027-01-04"); // un inicio futuro se respeta
    const r = buildPlan(plan, card, [], pagos, "2026-12-07");
    assert.equal(r.weeks[0].lunes, "2026-12-07");
    assert.equal(r.deudaInicial, 7000);
  });

  it("no vuelve a descontar los abonos de antes del corte y cuenta los de después", () => {
    const r = buildPlan(plan, card, [], pagos, "2026-12-07");
    // 7,000 del corte − 300 del sábado − 500 de la primera semana
    assert.equal(r.weeks[0].deudaRestante, 6200);
    // para el pago del 24 dic (1,500): 300 + 500 + 500 + 500 = 1,800 → sobran 300
    const sem = r.weeks.find((w) => w.vence > 0)!;
    assert.equal(sem.lunes, "2026-12-21");
    assert.equal(sem.pendiente, 0);
    assert.equal(sem.remanente, 300);
  });
});
