import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatearSoles, NOMBRE_DE_MEDIO_AL_PERSONAL, type ResumenDePagosAlPersonalDto } from '@capaz/shared';
import { descargarTexto } from '../../core/conecta/navegador.ts';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Lista } from '../../shared/ui/datos/lista.tsx';
import type { Columna } from '../../shared/ui/datos/lista-tipos.ts';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { verResumenDePagos } from './api-pagos.ts';
import { CLAVE_PERSONAL } from './claves.ts';
import { diaEnZona } from './logica.ts';
import { correrMes, csvDeResumen, mesDe, nombreDelCsvDeResumen, nombreDeMes, rangoDelMes, resumenVacio } from './logica-pagos-control.ts';
import { Cargando } from './marco.tsx';

type Persona = ResumenDePagosAlPersonalDto['porPersona'][number];
const soles = (n: number) => <span className="tabular-nums">{formatearSoles(n)}</span>;

const COLUMNAS: Array<Columna<Persona>> = [
  { id: 'persona', titulo: 'Persona', principal: true, celda: (p) => p.nombre },
  { id: 'pagos', titulo: 'Pagos', alinear: 'derecha', celda: (p) => <span className="tabular-nums">{p.pagos}</span>, valorDeOrden: (p) => p.pagos },
  { id: 'base', titulo: 'Le tocaba', alinear: 'derecha', celda: (p) => soles(p.baseCentimos), valorDeOrden: (p) => p.baseCentimos },
  { id: 'extras', titulo: 'Extras', alinear: 'derecha', celda: (p) => soles(p.extrasCentimos), valorDeOrden: (p) => p.extrasCentimos },
  { id: 'descuentos', titulo: 'Descuentos', alinear: 'derecha', celda: (p) => soles(p.descuentosCentimos), valorDeOrden: (p) => p.descuentosCentimos },
  { id: 'entregado', titulo: 'Entregado', alinear: 'derecha', celda: (p) => <span className="font-medium tabular-nums">{formatearSoles(p.entregadoCentimos)}</span>, valorDeOrden: (p) => p.entregadoCentimos },
];

const veces = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

function SelectorDeMes({ mes, mesActual, alCambiar }: { mes: string; mesActual: string; alCambiar: (mes: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 sm:justify-start">
      <Boton aria-label="Mes anterior" icono="atras" onClick={() => alCambiar(correrMes(mes, -1))} />
      <h2 aria-live="polite" className="min-w-40 text-center font-titulo text-lg font-semibold text-texto">{nombreDeMes(mes)}</h2>
      <Boton aria-label="Mes siguiente" icono="flecha-derecha" disabled={mes >= mesActual} onClick={() => alCambiar(correrMes(mes, 1))} />
    </div>
  );
}

/** Un renglón de la cuenta del mes: qué fue, cuántas veces y cuánto. */
function Renglon({ signo, etiqueta, detalle, centimos }: { signo: '' | '+' | '−'; etiqueta: string; detalle: string; centimos: number }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-2">
      <span className="min-w-0 text-texto">{etiqueta} <span className="text-sm text-texto-suave">· {detalle}</span></span>
      <span className="shrink-0 font-medium tabular-nums text-texto">{signo ? `${signo} ` : ''}{formatearSoles(centimos)}</span>
    </li>
  );
}

/** El total que salió y la cuenta de dónde sale: pagos, más adelantos, menos devoluciones. */
function Cifras({ r }: { r: ResumenDePagosAlPersonalDto }) {
  return (
    <section aria-label="Lo que salió para el personal" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-medium text-texto-suave">Salió para el personal</h3>
        <p className="font-titulo text-3xl font-semibold tabular-nums text-texto">{formatearSoles(r.salioCentimos)}</p>
      </div>
      <ul className="divide-y divide-borde border-t border-borde">
        <Renglon signo="" etiqueta="Entregado en pagos" detalle={veces(r.pagos.cantidad, 'pago', 'pagos')} centimos={r.pagos.entregadoCentimos} />
        <Renglon signo="+" etiqueta="Adelantos dados" detalle={veces(r.adelantos.cantidad, 'adelanto', 'adelantos')} centimos={r.adelantos.totalCentimos} />
        <Renglon signo="−" etiqueta="Lo que devolvieron" detalle={veces(r.devoluciones.cantidad, 'devolución', 'devoluciones')} centimos={r.devoluciones.totalCentimos} />
      </ul>
    </section>
  );
}

function PorMedio({ medios }: { medios: ResumenDePagosAlPersonalDto['porMedio'] }) {
  if (medios.length === 0) return null;
  return (
    <section aria-label="Por medio de pago" className="flex flex-col gap-2">
      <h3 className="font-medium text-texto">Cómo se pagó</h3>
      <ul className="flex flex-wrap gap-2">
        {medios.map((m) => (
          <li key={m.medio} className="rounded-control border border-borde bg-superficie px-3 py-2 text-sm text-texto">
            {NOMBRE_DE_MEDIO_AL_PERSONAL[m.medio]} <span className="font-medium tabular-nums">{formatearSoles(m.centimos)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Contenido({ r, mes }: { r: ResumenDePagosAlPersonalDto; mes: string }) {
  if (resumenVacio(r)) return <EstadoVacio titulo={`Sin pagos en ${nombreDeMes(mes).toLowerCase()}`} descripcion="Aquí verás cuánto salió para el personal cuando marques pagos como pagados." icono="cobro" />;
  return (
    <div className="flex flex-col gap-4">
      {r.completo ? null : <p role="status" className="rounded-tarjeta border border-aviso/35 bg-aviso/10 p-3 text-texto">Hay más pagos de los que caben en este resumen: los totales y la hoja de cálculo no están completos.</p>}
      <Cifras r={r} />
      <PorMedio medios={r.porMedio} />
      {r.porPersona.length > 0 ? (
        <section aria-label="Por persona" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium text-texto">Por persona</h3>
            <Boton onClick={() => descargarTexto(nombreDelCsvDeResumen(mes), csvDeResumen(r))}>Descargar para el contador (CSV)</Boton>
          </div>
          <Lista etiqueta="Pagado por persona" columnas={COLUMNAS} filas={r.porPersona} clave={(p) => p.colaboradorId} />
        </section>
      ) : null}
    </div>
  );
}

/** Resumen de un mes: cuánto salió para el personal, de dónde, por persona, y la hoja de cálculo para el contador. */
export function ResumenDePagos() {
  const [mesActual] = useState(() => mesDe(diaEnZona(new Date())));
  const [mes, setMes] = useState(mesActual);
  const consulta = useQuery({ queryKey: [...CLAVE_PERSONAL, 'pagos', 'resumen', mes], queryFn: async () => datosOError(await verResumenDePagos(rangoDelMes(mes))) });
  return (
    <div className="flex flex-col gap-4">
      <SelectorDeMes mes={mes} mesActual={mesActual} alCambiar={setMes} />
      {consulta.isPending ? (
        <Cargando etiqueta="Cargando resumen" />
      ) : consulta.isError ? (
        <EstadoVacio titulo="No pudimos cargar el resumen" descripcion={consulta.error.message} icono="cobro" accion={<Boton onClick={() => void consulta.refetch()}>Reintentar</Boton>} />
      ) : (
        <Contenido r={consulta.data} mes={mes} />
      )}
    </div>
  );
}
