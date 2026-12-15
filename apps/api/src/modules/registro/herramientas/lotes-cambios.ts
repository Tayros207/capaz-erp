import { exito, rechazo, type PagoDto } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeLote, codigoDePago } from '../domain/codigos.js';
import type { EstadoDePago } from '../domain/pagos-estados.js';
import { puedeAnularseElLote, puedeSacarseDelLote, type EstadoDeLote } from '../domain/pagos-lotes.js';
import { bloquearLote, cambiarLote } from '../repositories/lotes-de-pago.repository.js';
import { leerConfig, type ConfigDePagos } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { bloquearPagos, cambiarPago, pagosDelLote } from '../repositories/pagos.repository.js';
import { MODULO, propietarioDe } from './comun.js';
import { aLoteDto, ID_DE_LOTE_DE_EJEMPLO, loteComoDto, noExisteLote, pagosDelLoteComoDtos, ponerAlDiaElLote } from './lotes-comun.js';
import { ID_DE_PAGO_DE_EJEMPLO, noExistePago, pagoComoDto, rechazoDePago, sqlAhora } from './pagos-comun.js';

// Sacar un pago de un lote y anular un lote (§5.4): nada se borra; los pagos vuelven a «aprobado» con su motivo y su hecho.

const AVISO_DE_EXPORTADO = {
  codigo: 'lote_ya_exportado',
  nivel: 'comercial' as const,
  mensaje: 'El archivo que ya exportaste de este lote todavía incluye ese pago: no lo cargues en el banco. Exporta el lote de nuevo.',
};

/** Los pagos que quedaron libres, ya guardados, uno tras otro (una transacción atiende una consulta a la vez). */
async function dtosDe(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[], config: ConfigDePagos): Promise<PagoDto[]> {
  const salida: PagoDto[] = [];
  for (const id of ids) salida.push(await pagoComoDto(tx, ctx, id, config));
  return salida;
}

export const loteSacarPago = definirHerramienta('lote_sacar_pago', {
  modulo: MODULO,
  permiso: 'registro:pagos_ejecutar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Sacar un pago de un lote',
    paraQueSirve: 'Devuelve un pago del lote a «aprobado», con el motivo, para pagarlo después o en otro lote. El total del lote se recalcula. Si era el último pago del lote, el lote se anula solo.',
    cuandoUsarla: 'Cuando un pago no debe salir en este lote (el proveedor pidió esperar, falta saldo en el banco, hay una duda).',
    campos: [
      { nombre: 'loteId', queSeAnota: 'Identificador del lote.', ejemplo: ID_DE_LOTE_DE_EJEMPLO },
      { nombre: 'pagoId', queSeAnota: 'Identificador del pago que sale del lote.', ejemplo: ID_DE_PAGO_DE_EJEMPLO },
      { nombre: 'motivo', queSeAnota: 'Por qué sale del lote.', ejemplo: 'El proveedor pidió esperar al viernes' },
    ],
    ejemploTecleado: 'sacar el pago PAG-2026-0007 del lote LOT-2026-0001 porque el proveedor pidió esperar',
    ejemploHablado: 'saca el pago siete del lote, que espere',
    erroresComunes: ['El pago no está en ese lote o ya está pagado.', 'El lote ya está cerrado o anulado.', 'Falta el motivo.'],
    relacionadas: ['lote_ver', 'lote_anular', 'pago_marcar_fallido'],
  },
  auditar: (a) => ({ entidadTipo: 'lote', entidadId: a.loteId, resumen: { pagoId: a.pagoId } }),
  async ejecutar(a, ctx, tx) {
    const lote = await bloquearLote(tx, ctx, a.loteId, propietarioDe(ctx));
    if (!lote) return noExisteLote();
    const pago = (await bloquearPagos(tx, ctx, [a.pagoId], null)).get(a.pagoId);
    if (!pago) return noExistePago();
    const codigo = codigoDePago(pago.anio, pago.numero);
    const regla = puedeSacarseDelLote({ id: lote.id, estado: lote.estado as EstadoDeLote }, { codigo, estado: pago.estado as EstadoDePago, loteId: pago.loteId });
    if (!regla.ok) return rechazoDePago(regla);
    if (!(await cambiarPago(tx, ctx, pago.id, 'en_lote', { estado: 'aprobado', loteId: null }))) return rechazo('conflicto', 'El pago cambió mientras se sacaba del lote: vuelve a intentarlo.');
    const codigoLote = codigoDeLote(lote.anio, lote.numero);
    await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: pago.id, loteId: lote.id, accion: 'sacado_del_lote', estadoAnterior: 'en_lote', estadoNuevo: 'aprobado', motivo: a.motivo, datos: { lote: codigoLote, loteExportado: lote.estado === 'exportado' } });
    const final = await ponerAlDiaElLote(tx, ctx, lote.id);
    const config = await leerConfig(tx, ctx);
    return exito({ lote: aLoteDto(final), pagos: await pagosDelLoteComoDtos(tx, ctx, lote.id, config) }, { avisos: lote.estado === 'exportado' ? [AVISO_DE_EXPORTADO] : [] });
  },
});

export const loteAnular = definirHerramienta('lote_anular', {
  modulo: MODULO,
  permiso: 'registro:pagos_ejecutar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Anular un lote de pagos',
    paraQueSirve: 'Deja sin efecto un lote: todos sus pagos vuelven a «aprobado» para armar otro lote. Solo se puede si ninguno de sus pagos está pagado. Nada se borra: el lote queda anulado con su motivo y su historial.',
    cuandoUsarla: 'Cuando el lote se armó mal o no se va a pagar hoy.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del lote.', ejemplo: ID_DE_LOTE_DE_EJEMPLO },
      { nombre: 'motivo', queSeAnota: 'Por qué se anula.', ejemplo: 'Se armó con la cuenta equivocada' },
    ],
    ejemploTecleado: 'anular el lote LOT-2026-0001 porque se armó con la cuenta equivocada',
    ejemploHablado: 'anula el lote de hoy, no vamos a pagar',
    erroresComunes: ['Un pago del lote ya está pagado: el lote no se anula.', 'El lote ya está cerrado o anulado.', 'Falta el motivo.'],
    relacionadas: ['lote_ver', 'lote_sacar_pago', 'lote_armar'],
  },
  auditar: (a, d) => ({ entidadTipo: 'lote', entidadId: a.id, resumen: d ? { codigo: d.lote.codigo, liberados: d.pagos.length } : undefined }),
  async ejecutar(a, ctx, tx) {
    const lote = await bloquearLote(tx, ctx, a.id, propietarioDe(ctx));
    if (!lote) return noExisteLote();
    const pagos = await pagosDelLote(tx, ctx, lote.id, null, true);
    const regla = puedeAnularseElLote(lote.estado as EstadoDeLote, pagos.filter((p) => p.estado === 'pagado').length);
    if (!regla.ok) return rechazoDePago(regla);
    const codigoLote = codigoDeLote(lote.anio, lote.numero);
    for (const p of pagos) {
      if (!(await cambiarPago(tx, ctx, p.id, 'en_lote', { estado: 'aprobado', loteId: null }))) return rechazo('conflicto', 'Un pago cambió mientras se anulaba el lote: vuelve a intentarlo.');
      await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: p.id, loteId: lote.id, accion: 'sacado_del_lote', estadoAnterior: 'en_lote', estadoNuevo: 'aprobado', motivo: a.motivo, datos: { lote: codigoLote, porAnulacionDelLote: true } });
    }
    const hecho = await cambiarLote(tx, ctx, lote.id, ['armado', 'exportado'], { estado: 'anulado', anuladoPor: ctx.usuarioId, anuladoEn: sqlAhora(), motivoAnulacion: a.motivo });
    if (!hecho) return rechazo('conflicto', 'El lote cambió mientras se anulaba: vuelve a intentarlo.');
    await anotarEvento(tx, ctx, { entidad: 'lote', loteId: lote.id, accion: 'lote_anulado', estadoAnterior: lote.estado, estadoNuevo: 'anulado', motivo: a.motivo, datos: { lote: codigoLote, pagosLiberados: pagos.length, totalCentimos: lote.totalCentimos } });
    const config = await leerConfig(tx, ctx);
    return exito({ lote: await loteComoDto(tx, ctx, lote.id), pagos: await dtosDe(tx, ctx, pagos.map((p) => p.id), config) });
  },
});
