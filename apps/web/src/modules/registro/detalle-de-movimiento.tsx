import { Fragment } from 'react';
import type { MovimientoDto } from '@capaz/shared';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { esTransferencia, formatearDia, montoConSigno } from './logica.ts';
import { cuentaYMedio, renglonesDeProductos, textosDeMovimiento } from './logica-movimientos.ts';

// Celdas de un movimiento en las listas del módulo. Sin enlaces ni botones dentro: en el celular la celda principal va
// dentro de un botón (la tarjeta entera abre la ficha).

const CODIGO = /^(MOV|CXC|CXP)-\d{4}-\d+$/;

/** Un texto con partes « · » en el que los códigos (`MOV-…`, `CXC-…`) no se parten en dos líneas. */
export function TextoConCodigos({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(' · ').map((parte, i) => (
        <Fragment key={`${i}-${parte}`}>
          {i > 0 ? ' · ' : null}
          {CODIGO.test(parte) ? <span className="whitespace-nowrap">{parte}</span> : parte}
        </Fragment>
      ))}
    </>
  );
}

const CLASE_DE_TONO = { exito: 'text-exito', peligro: 'text-peligro', neutro: 'line-through', suave: 'text-texto-suave' } as const;

/** Monto con signo y tono; el signo también va en el texto, no solo en el color. */
export function Monto({ m }: { m: Pick<MovimientoDto, 'tipo' | 'montoCentimos' | 'estado' | 'transferenciaId'> }) {
  const { texto, tono } = montoConSigno(m);
  return <span className={`font-medium tabular-nums ${CLASE_DE_TONO[tono]}`}>{texto}</span>;
}

/** Qué se compró o vendió: un renglón por producto y, si no caben todos, cuántos más hay en la ficha. */
function RenglonesDeProductos({ lineas }: { lineas: MovimientoDto['lineas'] }) {
  if (lineas.length === 0) return null;
  const { renglones, restantes } = renglonesDeProductos(lineas);
  return (
    <span className="flex flex-col text-sm font-normal break-words text-texto-suave">
      {renglones.map((r, i) => <span key={lineas[i]!.id}>{r}</span>)}
      {restantes > 0 ? <span>y {restantes === 1 ? '1 producto más' : `${restantes} productos más`}</span> : null}
    </span>
  );
}

/** Arriba quién (o qué) con las insignias «Transferencia», «N productos», «Anulado»/«Corregido»; abajo, de qué fue y sus productos. */
export function DetalleDeMovimiento({ m }: { m: MovimientoDto }) {
  const { titulo, detalle } = textosDeMovimiento(m);
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="break-words">{titulo}</span>
        {esTransferencia(m) ? <Insignia tono="info">Transferencia</Insignia> : null}
        {m.lineas.length > 0 ? <Insignia tono="neutro">{m.lineas.length === 1 ? '1 producto' : `${m.lineas.length} productos`}</Insignia> : null}
        {m.estado === 'anulado' ? <Insignia tono="neutro">{m.reemplazadoPor ? 'Corregido' : 'Anulado'}</Insignia> : null}
      </span>
      {detalle ? <span className="text-sm font-normal break-words text-texto-suave"><TextoConCodigos texto={detalle} /></span> : null}
      <RenglonesDeProductos lineas={m.lineas} />
      {m.tipo === 'egreso' && !esTransferencia(m) ? <span className="text-xs font-normal text-texto-suave">Anotado el {formatearFechaHora(m.creadoEn)}</span> : null}
    </span>
  );
}

/** La fecha y, debajo, el código del movimiento (ninguno se parte en dos líneas). */
export function FechaYCodigo({ m }: { m: Pick<MovimientoDto, 'fecha' | 'codigo'> }) {
  return (
    <span className="flex flex-col">
      <span>{formatearDia(m.fecha)}</span>
      <span className="text-xs whitespace-nowrap text-texto-suave">{m.codigo}</span>
    </span>
  );
}

/** La cuenta y, debajo, el medio de pago; una sola línea si no hay medio que decir. */
export function CuentaYMedio({ m }: { m: Pick<MovimientoDto, 'cuentaNombre' | 'medioDePago' | 'transferenciaId'> }) {
  const { cuenta, medio } = cuentaYMedio(m);
  if (!medio) return <span>{cuenta}</span>;
  return (
    <span className="flex flex-col">
      <span>{cuenta}</span>
      <span className="text-xs text-texto-suave">{medio}</span>
    </span>
  );
}
