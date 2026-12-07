import { ESTILO } from './estilos.ts';

// El XML de una hoja: título, notas, encabezado fijo con filtro, filas con su formato, totales y ajuste de impresión.

/** `soles` y `precio` reciben céntimos y milésimas enteras; `porcentaje`, milésimas (1000 = 100 %); `fecha`, `AAAA-MM-DD`. */
export type TipoDeColumna = 'texto' | 'entero' | 'soles' | 'precio' | 'porcentaje' | 'fecha';
export type ColumnaDeHoja = { titulo: string; tipo: TipoDeColumna; ancho: number; total?: boolean };
export type ValorDeCelda = string | number | null;
export type FilaDeHoja = readonly ValorDeCelda[] | { seccion: string };
export type Hoja = {
  nombre: string;
  titulo: string;
  /** Líneas bajo el título: empresa, periodo, fecha de descarga. */
  notas: readonly string[];
  columnas: readonly ColumnaDeHoja[];
  filas: readonly FilaDeHoja[];
  /** Sin filtro en las hojas de resumen (con secciones no tendría sentido). */
  sinFiltro?: boolean;
};

export const escaparXml = (t: string): string =>
  // Excel rechaza los caracteres de control (salvo tabulador y saltos de línea).
  // oxlint-disable-next-line no-control-regex
  t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function letraDeColumna(indice: number): string {
  const resto = indice % 26;
  const antes = Math.floor(indice / 26);
  return (antes > 0 ? letraDeColumna(antes - 1) : '') + String.fromCharCode(65 + resto);
}

/** El número de serie de Excel de un día `AAAA-MM-DD`; `null` si no lo es. */
export function serieDeFecha(dia: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  return m ? (Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - Date.UTC(1899, 11, 30)) / 86_400_000 : null;
}

const DIVISOR: Partial<Record<TipoDeColumna, number>> = { soles: 100, precio: 1000, porcentaje: 1000 };

const deTexto = (ref: string, texto: string, estilo: number): string => `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(texto)}</t></is></c>`;

/** Una celda según el tipo de su columna. El texto va como texto: nunca se interpreta como fórmula. */
function celda(ref: string, valor: ValorDeCelda, tipo: TipoDeColumna): string {
  const estilo = ESTILO[tipo];
  if (valor === null || valor === '') return `<c r="${ref}" s="${estilo}"/>`;
  if (typeof valor === 'number') return `<c r="${ref}" s="${estilo}"><v>${valor / (DIVISOR[tipo] ?? 1)}</v></c>`;
  const serie = tipo === 'fecha' ? serieDeFecha(valor) : null;
  return serie === null ? deTexto(ref, valor, tipo === 'texto' ? estilo : ESTILO.texto) : `<c r="${ref}" s="${estilo}"><v>${serie}</v></c>`;
}

const ALTO_DE_LINEA = 13.8;
/** Excel no admite filas más altas: con un valor mayor da el archivo por dañado. */
const ALTO_MAXIMO = 409;

/** Alto de la fila según el texto más largo: no todos los programas la ajustan solos al abrir. */
export function altoDeFila(valores: readonly ValorDeCelda[], columnas: readonly ColumnaDeHoja[]): number {
  const lineas = valores.map((v, i) => {
    if (typeof v !== 'string' || columnas[i]?.tipo !== 'texto') return 1;
    return v.split('\n').reduce((n, parte) => n + Math.max(1, Math.ceil(parte.length / Math.max(1, columnas[i]!.ancho * 1.2))), 0);
  });
  return Math.min(ALTO_MAXIMO, Math.round((Math.max(1, ...lineas) * ALTO_DE_LINEA + 3) * 10) / 10);
}

const fila = (numero: number, celdas: string, alto?: number): string => `<row r="${numero}"${alto ? ` ht="${alto}" customHeight="1"` : ''}>${celdas}</row>`;

/** «Total» con la suma de las columnas marcadas. `SUBTOTAL` hace que al filtrar el total siga a lo visible. */
function filaDeTotal(numero: number, h: Hoja, primera: number, ultima: number): string {
  const celdas = h.columnas.map((c, i) => {
    const ref = `${letraDeColumna(i)}${numero}`;
    if (!c.total) return i === 0 ? deTexto(ref, 'Total', ESTILO.totalTexto) : `<c r="${ref}" s="${ESTILO.totalTexto}"/>`;
    const suma = h.filas.reduce((s, f) => s + ('seccion' in f ? 0 : typeof f[i] === 'number' ? (f[i] as number) : 0), 0) / (DIVISOR[c.tipo] ?? 1);
    const rango = `${letraDeColumna(i)}${primera}:${letraDeColumna(i)}${ultima}`;
    return `<c r="${ref}" s="${c.tipo === 'entero' ? ESTILO.totalEntero : ESTILO.totalSoles}"><f>SUBTOTAL(9,${rango})</f><v>${suma}</v></c>`;
  });
  return fila(numero, celdas.join(''), 17);
}

function filasDelCuerpo(h: Hoja, primera: number): string {
  return h.filas
    .map((f, i) => {
      const n = primera + i;
      if ('seccion' in f) return fila(n, h.columnas.map((_, c) => (c === 0 ? deTexto(`A${n}`, f.seccion, ESTILO.seccion) : `<c r="${letraDeColumna(c)}${n}" s="${ESTILO.seccion}"/>`)).join(''), 17);
      return fila(n, h.columnas.map((c, j) => celda(`${letraDeColumna(j)}${n}`, f[j] ?? null, c.tipo)).join(''), altoDeFila(f, h.columnas));
    })
    .join('');
}

/** Dónde queda el encabezado: título, notas y una fila en blanco antes. */
export const filaDeEncabezado = (h: Pick<Hoja, 'notas'>): number => h.notas.length + 3;

export function xmlDeHoja(h: Hoja): string {
  const encabezado = filaDeEncabezado(h);
  const primera = encabezado + 1;
  const ultima = encabezado + h.filas.length;
  const final = letraDeColumna(h.columnas.length - 1);
  const conTotal = h.filas.length > 0 && h.columnas.some((c) => c.total);
  const arriba = [
    fila(1, deTexto('A1', h.titulo, ESTILO.titulo), 22),
    ...h.notas.map((nota, i) => fila(i + 2, deTexto(`A${i + 2}`, nota, ESTILO.nota))),
    fila(encabezado, h.columnas.map((c, i) => deTexto(`${letraDeColumna(i)}${encabezado}`, c.titulo, ESTILO.encabezado)).join(''), 20),
  ].join('');
  const vacia = h.filas.length === 0 ? fila(primera, deTexto(`A${primera}`, 'No hay datos en este periodo.', ESTILO.nota)) : '';
  const juntas = [1, ...h.notas.map((_, i) => i + 2)].map((n) => `<mergeCell ref="A${n}:${final}${n}"/>`);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${encabezado}" topLeftCell="A${primera}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${primera}" sqref="A${primera}"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/><cols>${h.columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho}" customWidth="1"/>`).join('')}</cols>
<sheetData>${arriba}${filasDelCuerpo(h, primera)}${vacia}${conTotal ? filaDeTotal(ultima + 1, h, primera, ultima) : ''}</sheetData>
${!h.sinFiltro && h.filas.length > 0 ? `<autoFilter ref="A${encabezado}:${final}${ultima}"/>` : ''}<mergeCells count="${juntas.length}">${juntas.join('')}</mergeCells>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${h.columnas.reduce((s, c) => s + c.ancho, 0) > 95 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter></worksheet>`;
}
