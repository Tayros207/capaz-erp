import { useRef, useState } from 'react';
import { describir, GraficoVacio, MARGEN, MarcoDeGrafico, RejillaDelEje, TablaAlternativa, useAncho } from './grafico-comun.tsx';
import { LecturaDelPunto } from './grafico-apilado.tsx';
import { calcularEscala, pasoDeEtiquetas, posicionY } from './logica-grafico.ts';
import { comoSeries, lecturaDe, type SerieApilada } from './logica-grafico-apilado.ts';
import { ZonasDeLectura } from './zonas-de-lectura.tsx';

/** Un punto: lo real hasta donde se sabe y lo proyectado desde ahí. */
export type PuntoDeAvance = { corto: string; nombre: string; real: number | null; proyectado: number | null };

type Props = {
  etiqueta: string;
  nombres: { real: string; proyectado: string };
  color: string;
  puntos: readonly PuntoDeAvance[];
  formato: (n: number) => string;
  formatoDeEje: (n: number) => string;
  altura?: number;
};

type Trazo = { x: number; y: number; valor: number };
const linea = (t: readonly Trazo[]) => t.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('');
/** Más aire arriba que en los demás gráficos: el rótulo del cierre va siempre encima de su punto. */
const ARRIBA = 26;
/** El rótulo de un extremo necesita este ancho para no pisar al otro. */
const ANCHO_DE_ROTULO = 96;

function Extremo({ p, color, hueco, rotulo }: { p: Trazo; color: string; hueco?: boolean; rotulo: string | null }) {
  return (
    <>
      <circle cx={p.x} cy={p.y} r={4.5} fill={hueco ? 'var(--color-superficie)' : color} stroke={hueco ? color : 'var(--color-superficie)'} strokeWidth={2} />
      {rotulo === null ? null : <text x={p.x + 4} y={p.y - 12} textAnchor="end" fontSize="12" fontWeight="600" fill="var(--color-texto)" stroke="var(--color-superficie)" strokeWidth={4} paintOrder="stroke">{rotulo}</text>}
    </>
  );
}

/** Lo que se va sumando (línea llena con su área) y hasta dónde llegaría (línea cortada). */
export function GraficoDeAvance({ etiqueta, nombres, color, puntos, formato, formatoDeEje, altura = 236 }: Props) {
  const caja = useRef<HTMLDivElement>(null);
  const ancho = useAncho(caja);
  const ultimoReal = puntos.findLastIndex((p) => p.real !== null);
  const [elegido, setElegido] = useState<number | null>(null);
  if (ultimoReal === -1) return <GraficoVacio etiqueta={etiqueta} altura={120} />;

  const activo = elegido !== null && elegido < puntos.length ? elegido : ultimoReal;
  const conProyeccion = puntos.some((p) => p.proyectado !== null);
  const series: SerieApilada[] = [{ nombre: nombres.real, color, columna: 0 }, ...(conProyeccion ? [{ nombre: nombres.proyectado, color, columna: 0, hueca: true }] : [])];
  const categorias = puntos.map((p) => ({ corto: p.corto, nombre: p.nombre, valores: conProyeccion ? [p.real, p.proyectado] : [p.real] }));
  const datos = comoSeries(series, categorias);
  const escala = calcularEscala(datos);
  const areaAncho = ancho - MARGEN.izq - MARGEN.der;
  const areaAlto = altura - ARRIBA - MARGEN.abajo;
  const banda = areaAncho / puntos.length;
  const trazo = (de: (p: PuntoDeAvance) => number | null): Trazo[] => puntos.flatMap((p, i) => { const v = de(p); return v === null ? [] : [{ x: i * banda + banda / 2, y: posicionY(v, escala, areaAlto), valor: v }]; });
  const real = trazo((p) => p.real);
  const proyectado = trazo((p) => p.proyectado);
  const hoy = real.at(-1)!;
  const cierre = proyectado.at(-1);
  const y0 = posicionY(0, escala, areaAlto);
  const paso = pasoDeEtiquetas(puntos.length, areaAncho, 32);

  return (
    <MarcoDeGrafico etiqueta={etiqueta}>
      <LecturaDelPunto titulo={categorias[activo]!.nombre} series={series} valores={categorias[activo]!.valores} formato={formato} />
      <div ref={caja} className="relative w-full">
        <svg width={ancho} height={altura} role="img" aria-label={describir(etiqueta, datos, formato)} className="block max-w-full overflow-visible">
          <g transform={`translate(${MARGEN.izq} ${ARRIBA})`}>
            <RejillaDelEje marcas={escala.marcas} y={(n) => posicionY(n, escala, areaAlto)} ancho={areaAncho} formato={formatoDeEje} />
            <path d={`${linea(real)}L${hoy.x} ${y0}L${real[0]!.x} ${y0}Z`} fill={color} fillOpacity={0.1} />
            <path d={linea(real)} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {proyectado.length > 1 ? <path d={linea(proyectado)} fill="none" stroke={color} strokeWidth={2} strokeDasharray="5 5" strokeLinecap="round" /> : null}
            {cierre && proyectado.length > 1 ? <Extremo p={cierre} color={color} hueco rotulo={formatoDeEje(cierre.valor)} /> : null}
            <Extremo p={hoy} color={color} rotulo={cierre && cierre.x - hoy.x < ANCHO_DE_ROTULO ? null : hoy.x < ANCHO_DE_ROTULO / 2 ? null : formatoDeEje(hoy.valor)} />
            {puntos.map((p, i) => (i % paso === 0 ? <text key={p.nombre} x={i * banda + banda / 2} y={areaAlto + 18} textAnchor="middle" fontSize="12" fill="var(--color-texto-suave)">{p.corto}</text> : null))}
          </g>
        </svg>
        <ZonasDeLectura etiqueta={etiqueta} lecturas={categorias.map((c) => lecturaDe(series, c, formato))} activo={activo} alCambiar={setElegido} izquierda={MARGEN.izq} arriba={ARRIBA} ancho={areaAncho} alto={areaAlto + MARGEN.abajo} />
      </div>
      <TablaAlternativa etiqueta={etiqueta} series={datos} formato={formato} />
    </MarcoDeGrafico>
  );
}
