import { useRef, useState } from 'react';
import { describir, GraficoVacio, MARGEN, MarcoDeGrafico, RejillaDelEje, TablaAlternativa, useAncho } from './grafico-comun.tsx';
import { pasoDeEtiquetas, posicionY } from './logica-grafico.ts';
import { columnasDe, comoSeries, escalaApilada, lecturaDe, rutaDeColumna, sinValores, tramosDe, type CategoriaApilada, type SerieApilada } from './logica-grafico-apilado.ts';
import { ZonasDeLectura } from './zonas-de-lectura.tsx';

const ANCHO_MAXIMO = 24;
const SEPARACION = 2;

/** Muestra de color de una serie: rellena si es un dato, hueca si es una proyección. */
export function Muestra({ color, hueca }: { color: string; hueca?: boolean }) {
  return <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-[3px] border-2" style={{ borderColor: color, background: hueca ? `color-mix(in oklab, ${color} 18%, transparent)` : color }} />;
}

/** La leyenda con las cifras del punto que se está leyendo: nombre, muestra y valor, para no depender del color. */
export function LecturaDelPunto({ titulo, series, valores, formato }: { titulo: string; series: readonly Omit<SerieApilada, 'columna'>[]; valores: readonly (number | null)[]; formato: (n: number) => string }) {
  return (
    <div className="flex min-h-11 flex-col gap-1 text-sm">
      <span className="font-medium text-texto first-letter:uppercase">{titulo}</span>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
        {series.map((s, i) => (
          <li key={s.nombre} className="flex items-center gap-1.5 text-texto-suave">
            <Muestra color={s.color} hueca={s.hueca} />
            {s.nombre} <span className="font-semibold tabular-nums text-texto">{valores[i] == null ? 'sin dato' : formato(valores[i])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Props = {
  etiqueta: string;
  series: readonly SerieApilada[];
  categorias: readonly CategoriaApilada[];
  /** Cómo se escribe un valor completo (lectura y tabla) y cómo en el eje. */
  formato: (n: number) => string;
  formatoDeEje: (n: number) => string;
  altura?: number;
};

/** Las columnas de una categoría, con sus partes apiladas. */
function Columnas({ series, valores, ancho, y }: { series: readonly SerieApilada[]; valores: readonly (number | null)[]; ancho: number; y: (n: number) => number }) {
  return Array.from({ length: columnasDe(series) }, (_, col) => {
    const tramos = tramosDe(series, valores, col);
    return tramos.map((t, i) => {
      const s = series[t.serie]!;
      const punta = tramos.slice(i + 1).every((o) => Math.sign(o.hasta - o.desde) !== Math.sign(t.hasta - t.desde));
      // El hueco entre partes sale de la de arriba: así la suma sigue terminando en su sitio.
      const base = y(t.desde) - (t.desde === 0 ? 0 : Math.sign(t.hasta) * SEPARACION);
      const cima = Math.sign(t.hasta - t.desde) > 0 ? Math.min(base - 1, y(t.hasta)) : Math.max(base + 1, y(t.hasta));
      return <path key={s.nombre} d={rutaDeColumna(col * (ancho + SEPARACION), ancho, base, cima, punta ? 4 : 0)} fill={s.color} fillOpacity={s.hueca ? 0.18 : 1} stroke={s.hueca ? s.color : 'none'} strokeWidth={1.5} />;
    });
  });
}

/** Columnas por categoría, con partes apiladas. Se lee tocando, señalando o con las flechas; las cifras están también en «Ver datos». */
export function GraficoApilado({ etiqueta, series, categorias, formato, formatoDeEje, altura = 220 }: Props) {
  const caja = useRef<HTMLDivElement>(null);
  const ancho = useAncho(caja);
  const [elegido, setElegido] = useState<number | null>(null);
  if (categorias.length === 0 || sinValores(categorias)) return <GraficoVacio etiqueta={etiqueta} altura={120} />;

  const conDato = categorias.findLastIndex((c) => c.valores.some((v) => v !== null));
  const activo = Math.min(elegido ?? (conDato < 0 ? categorias.length - 1 : conDato), categorias.length - 1);
  const escala = escalaApilada(series, categorias);
  const areaAncho = ancho - MARGEN.izq - MARGEN.der;
  const areaAlto = altura - MARGEN.arr - MARGEN.abajo;
  const banda = areaAncho / categorias.length;
  const columnas = columnasDe(series);
  const anchoColumna = Math.max(3, Math.min(ANCHO_MAXIMO, (banda * 0.7) / columnas - SEPARACION));
  const inicio = (banda - columnas * anchoColumna - (columnas - 1) * SEPARACION) / 2;
  const paso = pasoDeEtiquetas(categorias.length, areaAncho, 40);
  const y = (v: number) => posicionY(v, escala, areaAlto);
  const punto = categorias[activo]!;
  const datos = comoSeries(series, categorias);

  return (
    <MarcoDeGrafico etiqueta={etiqueta}>
      <LecturaDelPunto titulo={punto.nombre} series={series} valores={punto.valores} formato={formato} />
      <div ref={caja} className="relative w-full">
        <svg width={ancho} height={altura} role="img" aria-label={describir(etiqueta, datos, formato)} className="block max-w-full overflow-visible">
          <g transform={`translate(${MARGEN.izq} ${MARGEN.arr})`}>
            <RejillaDelEje marcas={escala.marcas} y={y} ancho={areaAncho} formato={formatoDeEje} />
            {categorias.map((c, ci) => <g key={c.nombre} transform={`translate(${ci * banda + inicio} 0)`}><Columnas series={series} valores={c.valores} ancho={anchoColumna} y={y} /></g>)}
            {categorias.map((c, ci) => ((categorias.length - 1 - ci) % paso === 0 ? <text key={c.nombre} x={ci * banda + banda / 2} y={areaAlto + 18} textAnchor="middle" fontSize="12" fill="var(--color-texto-suave)">{c.corto}</text> : null))}
          </g>
        </svg>
        <ZonasDeLectura etiqueta={etiqueta} lecturas={categorias.map((c) => lecturaDe(series, c, formato))} activo={activo} alCambiar={setElegido} izquierda={MARGEN.izq} arriba={MARGEN.arr} ancho={areaAncho} alto={areaAlto + MARGEN.abajo} />
      </div>
      <TablaAlternativa etiqueta={etiqueta} series={datos} formato={formato} />
    </MarcoDeGrafico>
  );
}
