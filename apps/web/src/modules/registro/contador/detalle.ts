import { formatearSoles, type MovimientoDto } from '@capaz/shared';
import { formatearCantidad, milesimasATexto } from '../../../shared/formato/milesimas.ts';
import { detalleDeTrabajo } from '../logica-movimientos.ts';

// De qué fue cada movimiento, para las hojas del Excel.

function productosDe(m: MovimientoDto): string[] {
  return m.lineas.map((l) => {
    const cuenta = `${formatearCantidad(l.cantidadMilesimas, l.unidad)} × S/ ${milesimasATexto(l.precioUnitarioMilesimas)}`;
    return `${l.descripcion} · ${cuenta}${m.lineas.length > 1 ? ` = ${formatearSoles(l.subtotalCentimos)}` : ''}`;
  });
}

/** En un pago, el trabajo y su deuda; debajo, un renglón por producto. */
export function detalleDeMovimiento(m: MovimientoDto): string {
  const desc = m.descripcion?.trim() ?? '';
  let principal = desc;
  if (m.deudaId) {
    // La nota automática del abono y la del cobro importado ya van en el detalle del trabajo.
    const propia = desc === `Abono de ${m.deudaCodigo}` || /^Cobro:/.test(desc) ? '' : desc;
    principal = [detalleDeTrabajo(m), propia].filter(Boolean).join(' · ');
  }
  return [principal, ...productosDe(m)].filter(Boolean).join('\n');
}
