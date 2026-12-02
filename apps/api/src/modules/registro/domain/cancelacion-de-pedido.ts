import { formatearSoles, type CargaDe, type NombreDeHerramienta } from '@capaz/shared';

// Qué proponer a Finanzas cuando se cancela un pedido que ya tiene deuda. Puro: sin base ni framework.
// Regla: cada propuesta se puede aprobar por sí sola y en cualquier orden. El dinero que ya entró no se borra:
// si se devolvió, se anota su salida el día en que sale (un cierre de semana anterior no cambia).

export type DeudaDelPedido = { id: string; contactoId: string; totalCentimos: number; abonadoCentimos: number; notas: string | null };

export type PropuestaAlCancelar = { herramienta: NombreDeHerramienta; args: Record<string, unknown>; resumen: string };

type Pedido = Pick<CargaDe<'pedido.cancelado'>, 'id' | 'codigo' | 'destinoAdelanto'>;

/** Sumar el aviso a las notas que la deuda ya tenga, sin pasar del máximo de `deuda_editar` (2000). */
export const notasConAviso = (previas: string | null, aviso: string): string => (previas ? `${previas}\n${aviso}` : aviso).slice(-2000);

const anular = (p: Pedido, deuda: DeudaDelPedido): PropuestaAlCancelar => ({
  herramienta: 'deuda_anular',
  args: { id: deuda.id, motivo: `Pedido ${p.codigo} cancelado` },
  resumen: `Anular la deuda del pedido ${p.codigo}, que fue cancelado`,
});

/** Hubo pagos y nadie dijo qué pasó con ellos: no se adivina con dinero. Queda el aviso en la deuda. */
function preguntar(p: Pedido, deuda: DeudaDelPedido, falta: number): PropuestaAlCancelar {
  const abierta = falta > 0 ? ` La deuda sigue abierta por ${formatearSoles(falta)}.` : '';
  const aviso = `El pedido ${p.codigo} se canceló y el cliente ya había pagado ${formatearSoles(deuda.abonadoCentimos)}: falta decidir si se devuelve o se retiene.${abierta}`;
  return { herramienta: 'deuda_editar', args: { id: deuda.id, notas: notasConAviso(deuda.notas, aviso) }, resumen: aviso };
}

const devolver = (p: Pedido, deuda: DeudaDelPedido): PropuestaAlCancelar => ({
  herramienta: 'movimiento_registrar',
  args: {
    tipo: 'egreso',
    montoCentimos: deuda.abonadoCentimos,
    contactoId: deuda.contactoId,
    descripcion: `Devolución del pedido ${p.codigo}, que se canceló`,
    origen: 'modulo',
    origenRef: `pedido:${p.id}:devolucion`,
  },
  resumen: `Anotar la salida de ${formatearSoles(deuda.abonadoCentimos)} que devolviste por el pedido ${p.codigo}`,
});

/** La deuda baja a lo que ya se pagó: queda pagada y no se le sigue cobrando un pedido cancelado. */
function cerrar(p: Pedido, deuda: DeudaDelPedido, falta: number): PropuestaAlCancelar {
  const devuelto = p.destinoAdelanto === 'devuelto';
  return {
    herramienta: 'deuda_ajustar',
    args: {
      id: deuda.id,
      nuevoTotalCentimos: deuda.abonadoCentimos,
      motivoCodigo: 'otro',
      motivoTexto: `Pedido ${p.codigo} cancelado: lo pagado ${devuelto ? 'se devolvió' : 'se retiene'}`,
      origenRef: `pedido:${p.id}:cancelado`,
    },
    resumen: `Cerrar la deuda del pedido ${p.codigo}: ya no se cobran los ${formatearSoles(falta)} que faltaban`,
  };
}

export function propuestasAlCancelar(p: Pedido, deuda: DeudaDelPedido): PropuestaAlCancelar[] {
  if (deuda.abonadoCentimos <= 0) return [anular(p, deuda)];
  const falta = deuda.totalCentimos - deuda.abonadoCentimos;
  if (!p.destinoAdelanto) return [preguntar(p, deuda, falta)];
  return [...(p.destinoAdelanto === 'devuelto' ? [devolver(p, deuda)] : []), ...(falta > 0 ? [cerrar(p, deuda, falta)] : [])];
}
