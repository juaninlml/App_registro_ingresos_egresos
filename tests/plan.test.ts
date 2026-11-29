import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { conAbono, conPlan, listaPlanes, planDe, sinPlan, sugerencias } from "../lib/plan";
import { validateValue } from "../lib/validate";
import type { Card, Msi, PlanConfig } from "../lib/types";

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
