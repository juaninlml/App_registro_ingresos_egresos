const mxnFmt = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

/** Pesos con signo menos tipográfico (−), el mismo que usa la app al escribir egresos a mano. */
export const mxn = (n: number) => {
  const v = Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  return v < 0 ? `−${mxnFmt.format(-v)}` : mxnFmt.format(v === 0 ? 0 : v); // sin «−$0.00»
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function uid(): string {
  return crypto.randomUUID();
}
