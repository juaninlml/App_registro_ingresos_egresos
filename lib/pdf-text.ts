/**
 * Texto de un PDF «digital» (con capa de texto, como los de Mercado Pago), leído en el navegador sin OCR:
 * es instantáneo y sin errores de lectura. Los PDF escaneados no traen texto y se leen con OCR.
 */

export interface TextoPdf {
  str: string;
  x: number;
  y: number;
}

/** Junta los textos de una página en renglones (misma altura ±2 pt), de arriba abajo y de izquierda a derecha. */
export function agruparRenglones(items: TextoPdf[]): string {
  const filas: { y: number; items: TextoPdf[] }[] = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const fila = filas.find((f) => Math.abs(f.y - it.y) <= 2);
    if (fila) fila.items.push(it);
    else filas.push({ y: it.y, items: [it] });
  }
  return filas
    .sort((a, b) => b.y - a.y)
    .map((f) => f.items.sort((a, b) => a.x - b.x).map((i) => i.str.trim()).join("  "))
    .join("\n");
}

const MAX_PAGES = 14;

/** Devuelve el texto de cada página (vacío si el PDF es un escaneo sin texto). */
export async function textoDelPdf(file: File): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: "/tesseract/pdfjs-wasm/" }).promise;
  if (doc.numPages > MAX_PAGES) throw new Error(`El PDF tiene ${doc.numPages} páginas; el máximo es ${MAX_PAGES}.`);
  const paginas: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items: TextoPdf[] = [];
    for (const it of tc.items) {
      if ("str" in it) items.push({ str: it.str, x: it.transform[4], y: it.transform[5] });
    }
    paginas.push(agruparRenglones(items));
    page.cleanup();
  }
  return paginas;
}

/** ¿El PDF trae texto suficiente para leerlo sin OCR? */
export const tieneTexto = (paginas: string[]) => paginas.join("").replace(/\s/g, "").length > 200;
