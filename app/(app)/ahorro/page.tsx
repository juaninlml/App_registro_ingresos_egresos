"use client";
import Link from "next/link";
import { useState } from "react";
import { ApartadoModal, MovApartadoModal, SueldoForm, VariableModal, colorApartado, type Plantilla } from "@/components/Ahorro";
import { useComprasCredito } from "@/components/Cuentas";
import { useData, useTxMonths } from "@/components/DataProvider";
import { IconMas } from "@/components/icons";
import { AnimatedNumber, useToast } from "@/components/motion";
import { Badge, Btn, Card, PageHeader, Progress, Section, Skeleton, cx } from "@/components/ui";
import { SEMANAS_MES, apartadoEnMes, capacidadAhorro, fondoEmergencia, mesesPromedio, promedioVariable, repartir, totalApartado, type Capacidad, type Renglon, type Reparto } from "@/lib/ahorro";
import { fdate, fmonth, monthKey } from "@/lib/dates";
import { mxn } from "@/lib/money";
import type { Apartado } from "@/lib/types";

/** Partes de la barra «a dónde se va tu sueldo». */
const PARTES = [
  { k: "fijos", label: "Fijos", color: "bg-danger" },
  { k: "tarjetas", label: "Tarjetas", color: "bg-warn" },
  { k: "creditos", label: "Créditos", color: "bg-[#eb459e]" },
  { k: "variable", label: "Día a día", color: "bg-accent" },
  { k: "ahorro", label: "Puedes ahorrar", color: "bg-ok" },
] as const;

function Grupo({ signo, titulo, total, renglones, vacio, accion }: { signo: "+" | "−"; titulo: string; total: number; renglones: Renglon[]; vacio?: string; accion?: React.ReactNode }) {
  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-sm font-medium">{titulo}</span>
        <span className={cx("num shrink-0 text-sm font-semibold", signo === "+" ? "text-ok" : "text-fg")}>{signo} {mxn(total)}</span>
      </div>
      {renglones.length > 0 ? (
        <ul className="mt-1 space-y-0.5">
          {renglones.map((r) => (
            <li key={r.id} className="flex items-baseline justify-between gap-3 text-xs text-muted">
              <span className="min-w-0 truncate">{r.nombre}{r.detalle && <span className="opacity-70"> · {r.detalle}</span>}</span>
              <span className="num shrink-0">{mxn(r.monto)}</span>
            </li>
          ))}
        </ul>
      ) : vacio ? <p className="mt-0.5 text-xs text-muted">{vacio}</p> : null}
      {accion && <div className="mt-1.5">{accion}</div>}
    </li>
  );
}

/** Lo que puedes ahorrar: tu sueldo menos todo lo que ya tiene destino. */
function TuMes({ c, promedio, onVariable }: { c: Capacidad; promedio: number | null; onVariable: () => void }) {
  const { db, save } = useData();
  const toast = useToast();
  const meta = db.settings.metaAhorro ?? 0;
  const puedes = Math.max(0, Math.floor(c.puedes));
  const valores = { fijos: c.fijosTotal, tarjetas: c.tarjetasTotal, creditos: c.creditosTotal, variable: c.variable, ahorro: Math.max(0, c.puedes) };
  const base = Math.max(c.ingresosTotal, c.gastoMensual, 1);

  async function usarComoMeta() {
    if (await save("settings", { ...db.settings, metaAhorro: puedes })) toast({ tone: "ok", title: "Meta de ahorro actualizada", detail: `${mxn(puedes)} al mes: lo que sí puedes` });
  }

  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-muted">Puedes ahorrar al mes</div>
          <div className={cx("mt-1 text-3xl font-semibold sm:text-4xl", c.puedes < 0 ? "text-danger" : "text-ok")}>
            <AnimatedNumber value={c.puedes < 0 ? c.puedes : puedes} tone={{ up: "ok", down: "danger" }} />
          </div>
          {c.puedes > 0 && (
            <div className="num mt-0.5 text-xs text-muted">
              {db.fijos.some((f) => f.tipo === "ingreso" && f.frecuencia === "semanal")
                ? <>≈ {mxn(Math.floor(c.puedes / SEMANAS_MES))} por semana · {mxn(Math.floor(c.puedes / 2))} por quincena</>
                : <>≈ {mxn(Math.floor(c.puedes / 2))} por quincena · {mxn(Math.floor(c.puedes / SEMANAS_MES))} por semana</>}
            </div>
          )}
        </div>
        {c.puedes > 0 && meta !== puedes && (
          <Btn small onClick={() => void usarComoMeta()}>{meta ? `Cambiar mi meta (${mxn(meta)}) a esto` : "Usar como mi meta mensual"}</Btn>
        )}
      </div>

      {/* a dónde se va tu sueldo */}
      <div className="mt-4">
        <div className="flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={PARTES.map((p) => `${p.label} ${mxn(valores[p.k])}`).join(", ")}>
          {PARTES.map((p) => valores[p.k] > 0 && <div key={p.k} className={cx("bar-fill h-full first:rounded-l-full last:rounded-r-full", p.color)} style={{ width: `${(valores[p.k] / base) * 100}%` }} />)}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          {PARTES.map((p) => valores[p.k] > 0 && (
            <li key={p.k} className="flex items-center gap-1.5"><span aria-hidden className={cx("size-2 rounded-full", p.color)} />{p.label} <span className="num">{Math.round((valores[p.k] / base) * 100)}%</span></li>
          ))}
        </ul>
      </div>

      <ul className="mt-3 divide-y divide-border/60 border-t border-border">
        <Grupo signo="+" titulo="Ingresos fijos" total={c.ingresosTotal} renglones={c.ingresos} accion={<Link href="/movimientos#fijos" className="text-xs font-medium text-accent-text underline">Editar o agregar ingresos</Link>} />
        <Grupo signo="−" titulo="Gastos fijos" total={c.fijosTotal} renglones={c.fijos} vacio="Sin gastos fijos con débito o efectivo." accion={
          <span className="text-xs text-muted">
            {c.fijosCredito > 0 && <>Los {mxn(c.fijosCredito)} de fijos con crédito ya van en el pago de la tarjeta. </>}
            <Link href="/movimientos#fijos" className="font-medium text-accent-text underline">Editar fijos</Link>
          </span>
        } />
        <Grupo signo="−" titulo="Pagos a tarjetas" total={c.tarjetasTotal} renglones={c.tarjetas} vacio="Sin pagos de tarjeta este mes." accion={
          <Link href="/plan" className="text-xs font-medium text-accent-text underline">Ajustar el plan de abonos</Link>
        } />
        {(c.creditos.length > 0) && <Grupo signo="−" titulo="Créditos" total={c.creditosTotal} renglones={c.creditos} />}
        <Grupo
          signo="−"
          titulo="Día a día"
          total={c.variable}
          renglones={[]}
          vacio={c.variableFuente === "manual" ? "Lo que tú calculaste." : c.variableFuente === "promedio" ? "Tu promedio de los últimos 3 meses con débito y efectivo (sin fijos)." : "Aún no sabemos cuánto gastas en el día a día: ponlo para que el cálculo sea real."}
          accion={<button type="button" onClick={onVariable} className="text-xs font-medium text-accent-text underline">{c.variableFuente === "ninguno" ? "Calcular mi día a día" : "Cambiar"}</button>}
        />
        <li className="flex items-baseline justify-between gap-3 pt-3">
          <span className="text-sm font-semibold">Lo que puedes ahorrar</span>
          <span className={cx("num text-base font-semibold", c.puedes < 0 ? "text-danger" : "text-ok")}>{mxn(c.puedes)}</span>
        </li>
      </ul>

      {c.puedes < 0 && (
        <p role="alert" className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          Tus gastos superan tus ingresos por {mxn(-c.puedes)} al mes. Antes de ahorrar, busca dónde recortar: el día a día{c.tarjetasTotal > 0 ? " o el abono semanal a tu tarjeta" : ""}.
        </p>
      )}
      {c.puedes >= 0 && meta > puedes && (
        <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
          Tu meta de {mxn(meta)} al mes pide {mxn(meta - puedes)} más de lo que puedes. Ahorrar lo que sí puedes es mejor que no cumplir la meta.
        </p>
      )}
      {promedio !== null && c.variableFuente === "manual" && c.variable < promedio * 0.8 && (
        <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
          Ojo: pusiste {mxn(c.variable)} para el día a día, pero tu promedio real es {mxn(promedio)}.
        </p>
      )}
    </Card>
  );
}

function FilaApartado({ f, i, onMeter, onSacar, onEditar }: { f: Reparto; i: number; onMeter: () => void; onSacar: () => void; onEditar: () => void }) {
  const a = f.apartado;
  const c = colorApartado(a, i);
  const atrasado = !f.empieza && f.necesario !== null && f.sugerido + 1 < f.necesario;
  return (
    <li className="row-new">
      <Card className="relative overflow-hidden">
        <div aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: `linear-gradient(${c.from}, ${c.to})` }} />
        <div className="flex items-start justify-between gap-3 pl-1">
          <button type="button" onClick={onEditar} className="min-w-0 text-left" aria-label={`Editar ${a.nombre}`}>
            <div className="truncate text-sm font-semibold">{a.nombre}</div>
            <div className="text-xs text-muted">
              {a.meta ? <>Meta <span className="num">{mxn(a.meta)}</span></> : "Sin meta: ahorro libre"}
              {(a.inicio || a.fecha) && <> · {a.inicio ? `del ${fdate(a.inicio)}` : "desde ya"}{a.fecha ? ` al ${fdate(a.fecha)}` : ""}</>}
            </div>
          </button>
          {f.completo ? <Badge tone="ok">¡Completo!</Badge> : f.empieza ? <Badge tone="accent">Empieza en {fmonth(monthKey(f.empieza)).split(" ")[0]}</Badge> : atrasado ? <Badge tone="warn">No alcanza para la fecha</Badge> : null}
        </div>
        <div className="mt-2 flex items-baseline gap-1.5 pl-1">
          <span className="text-2xl font-semibold"><AnimatedNumber value={f.ahorrado} tone={{ up: "ok", down: "danger" }} /></span>
          {a.meta && <span className="num text-sm text-muted">de {mxn(a.meta)}</span>}
        </div>
        {a.meta && <div className="mt-2 pl-1"><Progress value={f.ahorrado} max={a.meta} tone={f.completo ? "ok" : "accent"} label={`Avance de ${a.nombre}`} /></div>}
        {!f.completo && (
          <p className="mt-2 pl-1 text-xs text-muted">
            {f.empieza ? (
              f.necesario ? <>Desde el {fdate(f.empieza)}: aparta <span className="num font-semibold text-fg">{mxn(Math.ceil(f.necesario))}</span> al mes{f.llegas && <> · llegas en {fmonth(monthKey(f.llegas))}</>}</> : <>Empiezas a apartar el {fdate(f.empieza)}.</>
            ) : f.sugerido > 0 ? (
              <>Aparta <span className="num font-semibold text-fg">{mxn(f.sugerido)}</span> al mes{f.llegas && <> · llegas en {fmonth(monthKey(f.llegas))}</>}</>
            ) : (
              "Este mes no queda para este apartado."
            )}
            {atrasado && f.necesario !== null && <> · para llegar a tiempo necesitas {mxn(Math.ceil(f.necesario))} al mes</>}
          </p>
        )}
        <div className="mt-3 flex gap-2 pl-1">
          <Btn small variant="primary" onClick={onMeter} disabled={f.completo}><IconMas size={16} />Apartar</Btn>
          <Btn small onClick={onSacar} disabled={f.ahorrado <= 0}>Sacar</Btn>
        </div>
      </Card>
    </li>
  );
}

export default function AhorroPage() {
  const { db, today } = useData();
  const meses = mesesPromedio(today);
  const txs = useTxMonths(meses);
  const compras = useComprasCredito();
  const [variable, setVariable] = useState(false);
  const [edit, setEdit] = useState<Apartado | "nuevo" | null>(null);
  const [plantilla, setPlantilla] = useState<Plantilla | null>(null);
  const [mov, setMov] = useState<{ apartado: Apartado; tipo: "meter" | "sacar"; sugerido: number } | null>(null);

  const cargando = !txs || !compras;
  const promedio = txs ? promedioVariable(meses.map((m) => txs[m] ?? []), db.cards) : null;
  const c = !cargando ? capacidadAhorro(db, today, Object.fromEntries(Object.entries(compras).map(([k, v]) => [k, v.lista])), promedio) : null;
  const reparto = c ? repartir(db.apartados, c.puedes, today) : null;
  const mes = monthKey(today);
  const esteMes = apartadoEnMes(db.apartados, mes);
  const total = totalApartado(db.apartados);
  const sinSueldo = !db.fijos.some((f) => f.tipo === "ingreso");

  const nuevo = (p: Plantilla | null) => {
    setPlantilla(p);
    setEdit("nuevo");
  };
  const plantillas: Plantilla[] = c
    ? [
        { nombre: "Fondo de emergencia", meta: c.gastoMensual > 0 ? fondoEmergencia(c.gastoMensual) : undefined, color: "verde" },
        { nombre: "Viaje", color: "azul" },
        { nombre: "Ahorro libre", color: "morado" },
      ]
    : [];

  return (
    <>
      <PageHeader
        title="Ahorro"
        sub="Ahorra lo que puedes, no lo que quisieras"
      />

      {sinSueldo && (
        <Section title="Primero, tu sueldo">
          <Card>
            <p className="mb-3 text-sm text-muted">Dinos cuánto te llega y queda fijo: la app le resta tus gastos fijos, lo que pagas a tus tarjetas y tu día a día para decirte cuánto sí puedes ahorrar.</p>
            <SueldoForm />
          </Card>
        </Section>
      )}

      {/* sin sueldo el cálculo solo diría «no alcanza»: primero se pide el sueldo */}
      {!sinSueldo && (
        <Section title={`Tu mes · ${fmonth(mes)}`}>
          {c ? <TuMes c={c} promedio={promedio} onVariable={() => setVariable(true)} /> : <Skeleton className="h-80 rounded-2xl" />}
        </Section>
      )}

      <Section title="Apartados" actions={db.apartados.length > 0 ? <Btn small variant="primary" onClick={() => nuevo(null)}><IconMas size={16} />Nuevo apartado</Btn> : undefined}>
        {!reparto ? (
          <Skeleton className="h-40 rounded-2xl" />
        ) : !db.apartados.length ? (
          <Card>
            <p className="text-sm text-muted">Un apartado le pone nombre a una parte de tu dinero: el dinero se queda en tu cuenta, pero ya sabes que es para tu meta. Empieza con uno:</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-3">
              {plantillas.map((p) => (
                <li key={p.nombre}>
                  <button type="button" onClick={() => nuevo(p)} className="press flex w-full flex-col items-start rounded-xl border border-border bg-surface-2/40 p-3 text-left hover:border-accent">
                    <span className="text-sm font-semibold">{p.nombre}</span>
                    <span className="text-xs text-muted">{p.nombre === "Fondo de emergencia" ? (p.meta ? `3 meses de tus gastos: ${mxn(p.meta)}` : "3 meses de tus gastos") : p.nombre === "Viaje" ? "Con meta y fecha" : "Sin meta, lo que vaya sobrando"}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Btn className="mt-3" onClick={() => nuevo(null)}><IconMas size={16} />Otro apartado</Btn>
          </Card>
        ) : (
          <>
            <Card className="mb-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-medium text-muted">Este mes apartaste</div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold"><AnimatedNumber value={esteMes} tone={{ up: "ok", down: "danger" }} /></span>
                    {reparto.asignado > 0 && <span className="num text-sm text-muted">de {mxn(reparto.asignado)}</span>}
                  </div>
                  {reparto.asignado > 0 && <div className="mt-2"><Progress value={esteMes} max={reparto.asignado} tone={esteMes >= reparto.asignado ? "ok" : "accent"} label="Avance de lo que te toca apartar este mes" /></div>}
                </div>
                <div>
                  <div className="text-xs font-medium text-muted">Total apartado</div>
                  <div className="mt-1 text-2xl font-semibold"><AnimatedNumber value={total} /></div>
                  <div className="mt-0.5 text-xs text-muted">Sigue en tus cuentas, ya con dueño</div>
                </div>
              </div>
              {!reparto.alcanza && reparto.necesarioTotal > 0 && (
                <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
                  Tus metas con fecha piden {mxn(Math.ceil(reparto.necesarioTotal))} al mes y puedes {mxn(Math.max(0, Math.floor(c!.puedes)))}. Se repartió en proporción; mueve alguna fecha o baja una meta.
                </p>
              )}
              {reparto.libre >= 1 && c!.puedes > 0 && (
                <p className="mt-3 rounded-xl bg-ok-soft px-3 py-2 text-sm text-ok">
                  Te sobran {mxn(reparto.libre)} al mes sin apartado: adelanta una meta o crea un ahorro libre.
                </p>
              )}
            </Card>
            <ul className="grid gap-3 sm:grid-cols-2">
              {reparto.filas.map((f, i) => (
                <FilaApartado
                  key={f.apartado.id}
                  f={f}
                  i={i}
                  onEditar={() => setEdit(f.apartado)}
                  onMeter={() => setMov({ apartado: f.apartado, tipo: "meter", sugerido: Math.max(0, f.sugerido - Math.max(0, apartadoEnMes([f.apartado], mes))) })}
                  onSacar={() => setMov({ apartado: f.apartado, tipo: "sacar", sugerido: 0 })}
                />
              ))}
              <li>
                <button type="button" onClick={() => nuevo(null)} className="press flex h-full min-h-32 w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-border p-4 text-sm font-medium text-muted hover:border-accent hover:text-fg">
                  <IconMas size={20} />Nuevo apartado
                </button>
              </li>
            </ul>
          </>
        )}
      </Section>

      <VariableModal key={String(variable)} open={variable} onClose={() => setVariable(false)} promedio={promedio} />
      <ApartadoModal edit={edit} plantilla={plantilla} onClose={() => setEdit(null)} />
      <MovApartadoModal mov={mov} onClose={() => setMov(null)} />
    </>
  );
}
