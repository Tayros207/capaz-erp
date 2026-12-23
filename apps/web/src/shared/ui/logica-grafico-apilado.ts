import { calcularEscala, type Escala, type SerieDeGrafico } from './logica-grafico.ts';

// Lógica pura de las columnas apiladas y de la lectura por toque. Sin React.

/** Una parte de una columna. `hueca`: lo proyectado, que se dibuja con borde y relleno tenue para no confundirlo con lo real. */
export type SerieApilada = { nombre: string; color: string; columna: number; hueca?: boolean };
/** `valores`: uno por serie, en el mismo orden; `null` es «no se sabe», no cero. */
export type CategoriaApilada = { corto: string; nombre: string; valores: readonly (number | null)[] };

export type Tramo = { serie: number; desde: number; hasta: number };

/** Los tramos de una columna: lo positivo se apila hacia arriba y lo negativo hacia abajo, los dos desde el cero. */
export function tramosDe(series: readonly SerieApilada[], valores: readonly (number | null)[], columna: number): Tramo[] {
  let arriba = 0;
  let abajo = 0;
  const tramos: Tramo[] = [];
  series.forEach((s, serie) => {
    const v = valores[serie] ?? 0;
    if (s.columna !== columna || v === 0) return;
    const desde = v > 0 ? arriba : abajo;
    if (v > 0) arriba += v;
    else abajo += v;
    tramos.push({ serie, desde, hasta: desde + v });
  });
  return tramos;
}

export const columnasDe = (series: readonly SerieApilada[]): number => Math.max(0, ...series.map((s) => s.columna + 1));

export function escalaApilada(series: readonly SerieApilada[], categorias: readonly CategoriaApilada[]): Escala {
  const extremos = categorias.flatMap((c) => Array.from({ length: columnasDe(series) }, (_, i) => tramosDe(series, c.valores, i)).flat().map((t) => ({ x: c.corto, y: t.hasta })));
  return calcularEscala([{ nombre: '', puntos: extremos }]);
}

export const sinValores = (categorias: readonly CategoriaApilada[]): boolean => categorias.every((c) => c.valores.every((v) => v === null));

/** Las mismas cifras para la tabla «Ver datos» y la descripción. Lo que no se sabe no lleva punto. */
export const comoSeries = (series: readonly SerieApilada[], categorias: readonly CategoriaApilada[]): SerieDeGrafico[] =>
  series.map((s, i) => ({ nombre: s.nombre, puntos: categorias.flatMap((c) => (c.valores[i] == null ? [] : [{ x: c.nombre, y: c.valores[i] }])) }));

/** «noviembre 2026: Ventas S/ 100.00 · Compras S/ 40.00». */
export const lecturaDe = (series: readonly { nombre: string }[], c: Pick<CategoriaApilada, 'nombre' | 'valores'>, formato: (n: number) => string): string =>
  `${c.nombre}: ${series.map((s, i) => `${s.nombre} ${c.valores[i] == null ? 'sin dato' : formato(c.valores[i])}`).join(' · ')}`;

/** Rectángulo con las esquinas redondeadas solo en la punta del dato; la base va recta. */
export function rutaDeColumna(x: number, ancho: number, yBase: number, yPunta: number, radio: number): string {
  const r = Math.min(radio, ancho / 2, Math.abs(yBase - yPunta));
  const s = yPunta <= yBase ? 1 : -1;
  return `M${x} ${yBase}V${yPunta + s * r}Q${x} ${yPunta} ${x + r} ${yPunta}H${x + ancho - r}Q${x + ancho} ${yPunta} ${x + ancho} ${yPunta + s * r}V${yBase}Z`;
}

/** Soles para un eje: enteros hasta 9,999; después «12 mil» y «1.2 M». El valor llega en céntimos. */
export function solesDeEje(centimos: number): string {
  const s = centimos / 100;
  const abs = Math.abs(s);
  if (abs >= 1_000_000) return `${Number((s / 1_000_000).toFixed(1))} M`;
  if (abs >= 10_000) return `${Number((s / 1_000).toFixed(1))} mil`;
  return s.toLocaleString('es-PE', { maximumFractionDigits: abs < 10 ? 2 : 0 });
}

/** A dónde mueve una tecla la lectura; `null` si la tecla no es de aquí. */
export function siguienteLectura(tecla: string, activo: number, cantidad: number): number | null {
  if (tecla === 'ArrowRight') return Math.min(cantidad - 1, activo + 1);
  if (tecla === 'ArrowLeft') return Math.max(0, activo - 1);
  if (tecla === 'Home') return 0;
  return tecla === 'End' ? cantidad - 1 : null;
}
