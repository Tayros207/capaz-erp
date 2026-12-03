import { Link } from 'react-router';
import { formatearSoles, type DeudaConAbonosDto } from '@capaz/shared';
import { unir } from '../../shared/ui/unir.ts';
import { TextoConCodigos } from './detalle-de-movimiento.tsx';
import { formatearDia } from './logica.ts';
import { historiaDeLaDeuda, tienePagosVigentes, type PasoDeHistoria } from './logica-historia.ts';

// Historia de una deuda: una línea de tiempo sencilla, del paso más antiguo al más reciente, con lo que quedaba después de
// cada uno. Los enlaces son de texto y van fuera de cualquier botón.

const ENLACE = 'inline-flex min-h-(--alto-control) items-center font-medium text-accion underline';
const COLOR_DEL_PUNTO: Record<PasoDeHistoria['clase'], string> = { inicio: 'text-texto-suave', abono: 'text-exito', abono_anulado: 'text-texto-suave', ajuste: 'text-aviso' };

function montoDelPaso(p: PasoDeHistoria): string {
  if (p.clase !== 'ajuste') return formatearSoles(p.montoCentimos);
  return `${p.montoCentimos > 0 ? '+' : '−'} ${formatearSoles(Math.abs(p.montoCentimos))}`;
}

function Paso({ p, deudaId, ultimo }: { p: PasoDeHistoria; deudaId: string; ultimo: boolean }) {
  const anulado = p.clase === 'abono_anulado';
  return (
    <li className={unir('relative pl-7', !ultimo && 'pb-5')}>
      {/* La línea que une este punto con el siguiente. */}
      {ultimo ? null : <span aria-hidden="true" className="absolute top-4 bottom-0 left-[0.3125rem] w-px bg-borde" />}
      <span aria-hidden="true" className={unir('absolute top-1.5 left-0 size-3 rounded-full border-2 border-current', COLOR_DEL_PUNTO[p.clase], p.clase === 'abono' ? 'bg-current' : 'bg-superficie')} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-texto-suave tabular-nums">{formatearDia(p.dia)}</span>
          <span className={unir('font-medium tabular-nums whitespace-nowrap', anulado ? 'text-texto-suave line-through' : 'text-texto')}>{montoDelPaso(p)}</span>
        </div>
        <p className={unir('font-medium break-words', anulado ? 'text-texto-suave line-through' : 'text-texto')}>{p.titulo}</p>
        {p.detalle ? <p className="text-sm break-words text-texto-suave"><TextoConCodigos texto={p.detalle} /></p> : null}
        <p className="text-sm text-texto">Queda <span className="font-medium tabular-nums">{formatearSoles(p.quedaCentimos)}</span></p>
        {p.movimientoId ? (
          <div className="flex flex-wrap gap-x-4">
            <Link to={`/m/registro/movimientos/${p.movimientoId}`} className={ENLACE}>Ver movimiento</Link>
            {p.conRecibo ? <Link to={`/m/registro/deudas/${deudaId}/abonos/${p.movimientoId}/recibo`} className={ENLACE}>Imprimir recibo</Link> : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** Al pie: lo que falta hoy según el servidor (manda sobre la cuenta de la historia) y lo que quedó a favor. */
function PieDeHistoria({ d }: { d: DeudaConAbonosDto }) {
  const estado = d.estado === 'anulada' ? 'Deuda anulada' : d.saldoCentimos === 0 ? 'Pagada por completo' : `Hoy falta ${formatearSoles(d.saldoCentimos)}`;
  const tono = d.estado === 'anulada' ? 'text-texto-suave' : d.saldoCentimos === 0 ? 'text-exito' : 'text-aviso';
  const quien = d.tipo === 'por_cobrar' ? 'A favor del cliente' : 'A tu favor';
  return (
    <div className="flex flex-col gap-1 border-t border-borde pt-3">
      <p className={unir('font-semibold tabular-nums', tono)}>{estado}</p>
      {d.aFavorCentimos > 0 ? <p className="text-sm text-texto-suave">{quien}: {formatearSoles(d.aFavorCentimos)} (no se devuelve)</p> : null}
    </div>
  );
}

/** La historia completa de la deuda: cuándo se anotó, cada pago (también los anulados) y cada cambio de total. */
export function HistoriaDeLaDeuda({ d }: { d: DeudaConAbonosDto }) {
  const pasos = historiaDeLaDeuda(d);
  return (
    <section aria-label="Historia" className="flex max-w-3xl flex-col gap-3">
      <h2 className="font-titulo font-semibold text-texto">Historia</h2>
      <ol className="flex flex-col rounded-tarjeta border border-borde bg-superficie p-4">
        {pasos.map((p, i) => <Paso key={p.clave} p={p} deudaId={d.id} ultimo={i === pasos.length - 1} />)}
      </ol>
      {tienePagosVigentes(d) ? null : <p className="text-sm text-texto-suave">Todavía no hay pagos.</p>}
      <PieDeHistoria d={d} />
    </section>
  );
}
