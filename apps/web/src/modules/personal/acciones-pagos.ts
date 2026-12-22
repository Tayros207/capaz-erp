import type { PagoAlPersonalDto, Respuesta } from '@capaz/shared';
import { pagarPago, prepararPago, verPago } from './api-pagos.ts';
import { argumentosDePagar, argumentosDePreparar, cuentaSinCambios, type FormularioDePago, type PagoPorHacer } from './logica-pagos.ts';

export type EnvioDePago = { respuesta: Respuesta<PagoAlPersonalDto>; /** La cuenta quedó guardada aunque el pago no se haya marcado. */ guardadoId: string | null };

/**
 * «Guardar para después» o «Marcar pagado» de un toque: si la cuenta cambió (o es nueva) se guarda primero, y luego se
 * paga. Si guardar funciona y pagar no, la cuenta queda guardada por pagar: nada se pierde ni se paga dos veces.
 */
export async function enviarPago(p: PagoPorHacer, f: FormularioDePago, pagar: boolean): Promise<EnvioDePago> {
  let id = p.pendienteId;
  if (!id || !cuentaSinCambios(p, f)) {
    const preparado = await prepararPago(argumentosDePreparar(p, f));
    if (!preparado.ok || !('datos' in preparado) || !pagar) return { respuesta: preparado, guardadoId: preparado.ok && 'datos' in preparado ? preparado.datos.id : null };
    id = preparado.datos.id;
  } else if (!pagar) {
    return { respuesta: await verPago(id), guardadoId: id };
  }
  return { respuesta: await pagarPago(argumentosDePagar(id, f)), guardadoId: id };
}
