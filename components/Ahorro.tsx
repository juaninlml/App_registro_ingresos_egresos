"use client";
import { useState } from "react";
import { COLORES, isColorId, type ColorId } from "@/components/CardVisual";
import { CuentaSelect } from "@/components/Cuentas";
import { useData } from "@/components/DataProvider";
import { Segmented, useToast } from "@/components/motion";
import { Btn, Field, Input, Modal, NumInput, Select } from "@/components/ui";
import { ahorrado, mesesHasta } from "@/lib/ahorro";
import { esDebito } from "@/lib/cuentas";
import { DIAS_SEMANA, SEMANAS_MES } from "@/lib/fijos";
import { monthKey } from "@/lib/dates";
import { mxn, round2, uid } from "@/lib/money";
import type { Apartado, GastoFijo } from "@/lib/types";

/** Colores que se ofrecen para los apartados (los mismos de las tarjetas). */
export const COLORES_APARTADO: ColorId[] = ["verde", "turquesa", "azul", "morado", "rosa", "naranja", "dorado", "rojo"];
export const colorApartado = (a: Pick<Apartado, "color">, i = 0) => COLORES[isColorId(a.color) ? a.color : COLORES_APARTADO[i % COLORES_APARTADO.length]];

/* ------------------------------ Sueldo (ingreso fijo) ------------------------------ */

type Frecuencia = "semanal" | "quincenal" | "mensual";
const POR_MES: Record<Frecuencia, number> = { semanal: SEMANAS_MES, quincenal: 2, mensual: 1 };

/** Captura rápida del sueldo: crea el ingreso fijo (semanal, mensual o los dos de cada quincena). */
export function SueldoForm({ onDone }: { onDone?: () => void }) {
  const { db, save, today } = useData();
  const toast = useToast();
  const [frecuencia, setFrecuencia] = useState<Frecuencia>("quincenal");
  const [diaSemana, setDiaSemana] = useState(5); // viernes
  const [monto, setMonto] = useState<number | "">("");
  const [dia, setDia] = useState<number | "">(30);
  const [metodo, setMetodo] = useState(db.cards.find(esDebito)?.id ?? "");
  const categoria = db.settings.categoriasIngreso.find((c) => /sueldo|n[oó]mina/i.test(c)) ?? db.settings.categoriasIngreso[0] ?? "Sueldo";

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const m = round2(Number(monto));
    const base = { tipo: "ingreso" as const, categoria, metodo: metodo || undefined, desde: monthKey(today) };
    const nuevos: GastoFijo[] =
      frecuencia === "quincenal"
        ? [
            { ...base, id: uid(), nombre: "Sueldo 1ª quincena", monto: m, dia: 15 },
            { ...base, id: uid(), nombre: "Sueldo 2ª quincena", monto: m, dia: 30 },
          ]
        : frecuencia === "semanal"
          ? [{ ...base, id: uid(), nombre: "Sueldo semanal", frecuencia: "semanal", monto: m, dia: diaSemana }]
          : [{ ...base, id: uid(), nombre: "Sueldo", monto: m, dia: Math.min(31, Math.max(1, Math.round(Number(dia)))) }];
    onDone?.();
    if (await save("fijos", [...db.fijos, ...nuevos])) {
      toast({ tone: "ok", title: "Sueldo guardado", detail: `${frecuencia === "semanal" ? "≈ " : ""}${mxn(round2(m * POR_MES[frecuencia]))} al mes · queda en tus ingresos fijos` });
    }
  }

  return (
    <form onSubmit={guardar} className="grid grid-cols-2 gap-3">
      <div className="col-span-2">
        <Segmented full label="Cada cuánto te pagan" value={frecuencia} onChange={setFrecuencia} options={[{ value: "semanal", label: "Semana" }, { value: "quincenal", label: "Quincena" }, { value: "mensual", label: "Mes" }]} />
      </div>
      <div className={frecuencia === "quincenal" ? "col-span-2" : ""}>
        <Field label={frecuencia === "semanal" ? "Lo que te llega cada semana" : frecuencia === "quincenal" ? "Lo que te llega cada quincena" : "Lo que te llega al mes"} hint="Lo que realmente recibes, ya con descuentos">
          <NumInput value={monto} onChange={setMonto} min={0.01} required placeholder="0.00" autoFocus data-autofocus />
        </Field>
      </div>
      {frecuencia === "mensual" && (
        <Field label="Día de pago"><NumInput value={dia} onChange={setDia} min={1} max={31} step={1} required /></Field>
      )}
      {frecuencia === "semanal" && (
        <Field label="Día de pago">
          <Select value={diaSemana} onChange={(e) => setDiaSemana(Number(e.target.value))}>
            {DIAS_SEMANA.map((d, i) => <option key={d} value={i + 1}>{d[0].toUpperCase() + d.slice(1)}</option>)}
          </Select>
        </Field>
      )}
      <div className="col-span-2">
        <Field label="Te llega a" hint={frecuencia === "quincenal" ? "Se registran dos ingresos fijos: el 15 y el 30 de cada mes." : frecuencia === "semanal" ? `Se registra un ingreso fijo cada ${DIAS_SEMANA[diaSemana - 1]}.` : undefined}>
          <CuentaSelect value={metodo} onChange={setMetodo} solo="debito" />
        </Field>
      </div>
      {!!monto && (
        <p className="col-span-2 rounded-xl bg-ok-soft px-3 py-2 text-sm text-ok">
          Al mes: <span className="num font-semibold">{frecuencia === "semanal" && "≈ "}{mxn(round2(Number(monto) * POR_MES[frecuencia]))}</span>
          {frecuencia === "semanal" && <span className="block text-xs opacity-80">Un mes trae 4 o 5 semanas; para ahorrar se usa el promedio (52 semanas ÷ 12).</span>}
        </p>
      )}
      <Btn variant="primary" type="submit" className="col-span-2">Guardar sueldo</Btn>
    </form>
  );
}

/* ------------------------------ Día a día ------------------------------ */

/** Cuánto se va al mes en el día a día: lo que tú digas o el promedio de tus últimos meses. */
export function VariableModal({ open, onClose, promedio }: { open: boolean; onClose: () => void; promedio: number | null }) {
  const { db, save } = useData();
  const toast = useToast();
  const [monto, setMonto] = useState<number | "">(db.settings.gastoVariable ?? (promedio !== null ? Math.round(promedio) : ""));

  async function guardar(valor: number | undefined) {
    onClose();
    if (await save("settings", { ...db.settings, gastoVariable: valor })) {
      toast({ tone: "accent", title: "Día a día actualizado", detail: valor === undefined ? "Se usará el promedio de tus últimos meses" : `${mxn(valor)} al mes` });
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Día a día">
      <form onSubmit={(e) => { e.preventDefault(); void guardar(round2(Number(monto) || 0)); }} className="space-y-3">
        <p className="text-sm text-muted">Comida, transporte, salidas, farmacia… todo lo que no es fijo y pagas con débito o efectivo. Lo que compras con crédito ya va en el pago de la tarjeta.</p>
        <Field label="Lo que se te va al mes" hint={promedio !== null ? `Tu promedio de los últimos 3 meses: ${mxn(promedio)}` : "Aún no hay meses completos registrados para sacar un promedio."}>
          <NumInput value={monto} onChange={setMonto} min={0} required placeholder="0.00" autoFocus data-autofocus />
        </Field>
        <div className="flex flex-wrap gap-2">
          {promedio !== null && db.settings.gastoVariable !== undefined && (
            <Btn onClick={() => void guardar(undefined)}>Usar mi promedio</Btn>
          )}
          <Btn variant="primary" type="submit" className="flex-1">Guardar</Btn>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------ Apartados ------------------------------ */

export interface Plantilla {
  nombre: string;
  meta?: number;
  color?: ColorId;
}

/** Crear o editar un apartado. */
export function ApartadoModal({ edit, plantilla, onClose }: { edit: Apartado | "nuevo" | null; plantilla?: Plantilla | null; onClose: () => void }) {
  return (
    <Modal open={edit !== null} onClose={onClose} title={edit === "nuevo" ? "Nuevo apartado" : "Editar apartado"}>
      {edit !== null && <ApartadoForm key={edit === "nuevo" ? `nuevo-${plantilla?.nombre ?? ""}` : edit.id} apartado={edit === "nuevo" ? null : edit} plantilla={plantilla} onDone={onClose} />}
    </Modal>
  );
}

function ApartadoForm({ apartado, plantilla, onDone }: { apartado: Apartado | null; plantilla?: Plantilla | null; onDone: () => void }) {
  const { db, save, today } = useData();
  const toast = useToast();
  const [f, setF] = useState({
    nombre: apartado?.nombre ?? plantilla?.nombre ?? "",
    meta: (apartado?.meta ?? plantilla?.meta ?? "") as number | "",
    inicio: apartado?.inicio ?? "",
    fecha: apartado?.fecha ?? "",
    color: (apartado?.color ?? plantilla?.color ?? COLORES_APARTADO[db.apartados.length % COLORES_APARTADO.length]) as string,
    inicial: "" as number | "",
  });

  // con meta y fecha de fin: cuánto tocaría al mes
  const plan = (() => {
    if (f.meta === "" || !(Number(f.meta) > 0) || !f.fecha) return null;
    const desde = f.inicio && f.inicio > today ? f.inicio : today;
    const ya = apartado ? Math.max(0, ahorrado(apartado)) : Number(f.inicial) || 0;
    const meses = mesesHasta(desde, f.fecha);
    return { meses, mensual: Math.ceil(Math.max(0, Number(f.meta) - ya) / meses) };
  })();

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const inicial = round2(Number(f.inicial) || 0);
    const nuevo: Apartado = {
      id: apartado?.id ?? uid(),
      nombre: f.nombre.trim(),
      meta: f.meta === "" || Number(f.meta) <= 0 ? undefined : round2(Number(f.meta)),
      // empezar hoy o antes es lo mismo que «desde ya»
      inicio: f.inicio && f.inicio > today ? f.inicio : undefined,
      fecha: f.fecha || undefined,
      color: f.color,
      movimientos: apartado?.movimientos ?? (inicial > 0 ? [{ id: uid(), fecha: today, monto: inicial, nota: "Lo que ya tenía", inicial: true }] : []),
    };
    const next = apartado ? db.apartados.map((a) => (a.id === apartado.id ? nuevo : a)) : [...db.apartados, nuevo];
    onDone();
    if (await save("apartados", next)) {
      toast({ tone: "ok", title: apartado ? "Apartado actualizado" : "Apartado creado", detail: `${nuevo.nombre}${nuevo.meta ? ` · meta ${mxn(nuevo.meta)}` : ""}` });
    }
  }

  async function borrar() {
    if (!apartado) return;
    const ya = ahorrado(apartado);
    if (!confirm(`¿Quitar el apartado «${apartado.nombre}»?${ya > 0 ? ` Los ${mxn(ya)} que tenía vuelven a quedar libres en tus cuentas.` : ""}`)) return;
    onDone();
    if (await save("apartados", db.apartados.filter((a) => a.id !== apartado.id))) {
      toast({ tone: "muted", title: "Apartado quitado", detail: apartado.nombre });
    }
  }

  return (
    <form onSubmit={guardar} className="grid grid-cols-2 gap-3">
      <div className="col-span-2">
        <Field label="¿Para qué es?"><Input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required maxLength={60} placeholder="Fondo de emergencia, viaje, enganche…" autoFocus data-autofocus /></Field>
      </div>
      <div className="col-span-2">
        <Field label="Meta" hint="Opcional: cuánto quieres juntar"><NumInput value={f.meta} onChange={(n) => setF({ ...f, meta: n })} min={0} placeholder="Sin meta" /></Field>
      </div>
      <Field label="Empiezo" hint="Vacío: desde ya">
        <Input type="date" value={f.inicio} min={today} max={f.fecha || undefined} onChange={(e) => setF({ ...f, inicio: e.target.value })} />
      </Field>
      <Field label="Termino" hint="Opcional: para cuándo lo quieres">
        <Input type="date" value={f.fecha} min={f.inicio && f.inicio > today ? f.inicio : today} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
      </Field>
      {plan && (
        <p className="col-span-2 -mt-1 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
          Son {plan.meses} {plan.meses === 1 ? "mes" : "meses"} de aportaciones: <span className="num font-semibold text-fg">{mxn(plan.mensual)}</span> al mes.
        </p>
      )}
      {!apartado && (
        <div className="col-span-2">
          <Field label="¿Ya tienes algo juntado?" hint="Opcional: lo que ya tienes guardado para esto"><NumInput value={f.inicial} onChange={(n) => setF({ ...f, inicial: n })} min={0} placeholder="0.00" /></Field>
        </div>
      )}
      <fieldset className="col-span-2">
        <legend className="mb-1 block text-xs font-medium text-muted">Color</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color del apartado">
          {COLORES_APARTADO.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={f.color === id}
              aria-label={COLORES[id].nombre}
              onClick={() => setF({ ...f, color: id })}
              className={`h-8 w-8 rounded-full border-2 transition ${f.color === id ? "border-fg ring-2 ring-accent/40" : "border-transparent hover:scale-110"}`}
              style={{ background: `linear-gradient(135deg, ${COLORES[id].from}, ${COLORES[id].to})` }}
            />
          ))}
        </div>
      </fieldset>
      <div className="col-span-2 flex gap-2">
        {apartado && <Btn variant="danger" onClick={() => void borrar()}>Quitar</Btn>}
        <Btn variant="primary" type="submit" className="flex-1">{apartado ? "Guardar cambios" : "Crear apartado"}</Btn>
      </div>
    </form>
  );
}

/** Meter o sacar dinero de un apartado. */
export function MovApartadoModal({ mov, onClose }: { mov: { apartado: Apartado; tipo: "meter" | "sacar"; sugerido: number } | null; onClose: () => void }) {
  return (
    <Modal open={mov !== null} onClose={onClose} title={mov ? `${mov.tipo === "meter" ? "Apartar en" : "Sacar de"} ${mov.apartado.nombre}` : ""}>
      {mov && <MovForm key={mov.apartado.id + mov.tipo} {...mov} onDone={onClose} />}
    </Modal>
  );
}

function MovForm({ apartado, tipo, sugerido, onDone }: { apartado: Apartado; tipo: "meter" | "sacar"; sugerido: number; onDone: () => void }) {
  const { db, save, today } = useData();
  const toast = useToast();
  const ya = ahorrado(apartado);
  const falta = apartado.meta ? Math.max(0, round2(apartado.meta - ya)) : null;
  const inicial = tipo === "meter" ? (sugerido > 0 ? (falta !== null ? Math.min(sugerido, falta) : sugerido) : "") : "";
  const [monto, setMonto] = useState<number | "">(inicial || "");
  const [nota, setNota] = useState("");
  const max = tipo === "sacar" ? Math.max(0, ya) : undefined;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const m = round2(Number(monto));
    if (!(m > 0)) return;
    const mov = { id: uid(), fecha: today, monto: tipo === "meter" ? m : -m, nota: nota.trim() || undefined };
    onDone();
    const next = db.apartados.map((a) => (a.id === apartado.id ? { ...a, movimientos: [...a.movimientos, mov] } : a));
    if (await save("apartados", next)) {
      const total = round2(ya + mov.monto);
      const cumplida = tipo === "meter" && apartado.meta && total >= apartado.meta && ya < apartado.meta;
      toast({
        tone: tipo === "meter" ? "ok" : "muted",
        title: cumplida ? `¡Meta cumplida: ${apartado.nombre}!` : tipo === "meter" ? `Apartaste ${mxn(m)}` : `Sacaste ${mxn(m)}`,
        detail: `${apartado.nombre}: ${mxn(total)}${apartado.meta ? ` de ${mxn(apartado.meta)}` : ""}`,
      });
    }
  }

  return (
    <form onSubmit={guardar} className="space-y-3">
      <p className="text-sm text-muted">
        Tienes <span className="num font-semibold text-fg">{mxn(ya)}</span>{apartado.meta ? <> de <span className="num">{mxn(apartado.meta)}</span></> : null}.{" "}
        {tipo === "meter" ? "El dinero se queda en tu cuenta; aquí solo le pones nombre." : "Lo que saques vuelve a quedar libre en tus cuentas."}
      </p>
      <Field label={tipo === "meter" ? "Cuánto apartas" : "Cuánto sacas"} hint={tipo === "meter" && sugerido > 0 ? `Lo que te toca este mes con lo que puedes ahorrar: ${mxn(sugerido)}` : max !== undefined ? `Máximo ${mxn(max)}` : undefined}>
        <NumInput value={monto} onChange={setMonto} min={0.01} max={max} required placeholder="0.00" autoFocus data-autofocus />
      </Field>
      <Field label="Nota" hint="Opcional"><Input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={80} placeholder={tipo === "meter" ? "Quincena del 15…" : "Para qué lo usaste"} /></Field>
      <Btn variant={tipo === "meter" ? "primary" : "danger"} type="submit" className="w-full">{tipo === "meter" ? "Apartar" : "Sacar"}</Btn>
    </form>
  );
}
