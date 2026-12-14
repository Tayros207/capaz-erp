import type { GrupoDeDeudaDto, MovimientoDeListadoDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { TextoConCodigos } from './detalle-de-movimiento.tsx';
import { formatearDia } from './logica.ts';
import { accionDeAbono, avanceDeDeuda, cuentasYMedios, detalleDeTrabajo, rutaParaAbonar, textoDePagos, textosDeMovimiento, type Agrupada } from './logica-movimientos.ts';

// Celdas de una fila «Por trabajo» (los pagos vigentes de una deuda juntos). La principal no lleva botones: en el celular
// va dentro de uno; «Cobrar»/«Pagar» va en la celda del avance.

/** Quién, cuántos pagos y, debajo, de qué trabajo es (concepto y código de la deuda). */
export function DetalleDeTrabajo({ m }: { m: Agrupada }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="break-words">{textosDeMovimiento(m).titulo}</span>
        <Insignia tono="info">{textoDePagos(m.grupo)}<span aria-hidden="true">&nbsp;›</span></Insignia>
      </span>
      <span className="text-sm font-normal break-words text-texto-suave"><TextoConCodigos texto={detalleDeTrabajo(m)} /></span>
    </span>
  );
}

export function CuentasDeTrabajo({ g }: { g: GrupoDeDeudaDto }) {
  const { cuentas, medios } = cuentasYMedios(g);
  return (
    <span className="flex flex-col">
      <span>{cuentas}</span>
      {medios ? <span className="text-xs text-texto-suave">{medios}</span> : null}
    </span>
  );
}

export type Acciones = { puedeAbonar: boolean; ir: (ruta: string) => void };

/** «Pagado S/ X de S/ Y», una barra fina (el texto dice lo mismo) y lo que falta; «Cobrar»/«Pagar» si toca. */
export function AvanceDeTrabajo({ m, acciones }: { m: Agrupada; acciones: Acciones }) {
  const avance = avanceDeDeuda(m.grupo);
  if (!avance) return <span className="text-texto-suave">—</span>;
  const accion = accionDeAbono(m.grupo, acciones.puedeAbonar);
  const deudaId = m.deudaId;
  return (
    <span className="flex min-w-0 flex-col gap-1 sm:min-w-60">
      <span className="text-sm tabular-nums">Pagado <span className="whitespace-nowrap">{avance.pagado}</span> de <span className="whitespace-nowrap">{avance.total}</span></span>
      <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-superficie-alta">
        <span className={`block h-full rounded-full ${avance.falta ? 'bg-aviso' : 'bg-exito'}`} style={{ width: `${avance.porcentaje}%` }} />
      </span>
      {/* Lo que falta y el botón van en la misma línea: la fila queda baja y entran más trabajos en la pantalla. */}
      <span className="flex items-center justify-between gap-2">
        <span className={`text-xs tabular-nums ${avance.falta ? 'text-texto-suave' : 'text-exito'}`}>{avance.falta ? `Falta ${avance.falta}` : 'Pagado completo'}</span>
        {accion && deudaId ? (
          // El botón no debe abrir además la ficha (la fila entera es clicable en la tabla).
          <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Boton variante="primario" aria-label={`${accion} ${m.deudaCodigo ?? ''}`.trim()} onClick={() => acciones.ir(rutaParaAbonar(deudaId))}>{accion}</Boton>
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** La fecha del último pago, dicho así debajo. */
export function FechaDeTrabajo({ m }: { m: Pick<MovimientoDeListadoDto, 'fecha'> }) {
  return (
    <span className="flex flex-col">
      <span>{formatearDia(m.fecha)}</span>
      <span className="text-xs whitespace-nowrap text-texto-suave">último pago</span>
    </span>
  );
}
