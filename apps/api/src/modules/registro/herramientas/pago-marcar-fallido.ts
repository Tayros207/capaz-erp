import { exito, rechazo } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { codigoDeLote, codigoDePago } from '../domain/codigos.js';
import type { EstadoDePago } from '../domain/pagos-estados.js';
import { puedeMarcarseFallido, type EstadoDeLote } from '../domain/pagos-lotes.js';
import { bloquearLote } from '../repositories/lotes-de-pago.repository.js';
import { leerConfig } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { bloquearPagos, cambiarPago, verPago } from '../repositories/pagos.repository.js';
import { MODULO, propietarioDe } from './comun.js';
import { aLoteDto, noExisteLote, ponerAlDiaElLote } from './lotes-comun.js';
import { ID_DE_PAGO_DE_EJEMPLO, noExistePago, pagoComoDto, rechazoDePago } from './pagos-comun.js';

// Marcar un pago como fallido (D3): «fallido» no es un estado. El banco lo rechazó o no se pudo pagar: el pago sale del lote y
// vuelve a «pendiente», sin aprobaciones, para corregirlo y aprobarlo de nuevo. El motivo queda en el hecho `fallo`.

export const pagoMarcarFallido = definirHerramienta('pago_marcar_fallido', {
  modulo: MODULO,
  permiso: 'registro:pagos_ejecutar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Marcar un pago como fallido',
    paraQueSirve: 'Avisa que un pago de un lote no se pudo hacer (el banco lo rechazó, la cuenta es incorrecta, falta saldo). El pago sale del lote y vuelve a «pendiente» sin aprobaciones, con el motivo en su historial. Si con eso el lote se queda sin pagos por pagar, se cierra (si hay pagados) o se anula (si quedó vacío).',
    cuandoUsarla: 'Cuando intentaste pagar en el banco y no salió. Para sacarlo del lote sin que falle, usa «lote_sacar_pago».',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del pago que está en un lote.', ejemplo: ID_DE_PAGO_DE_EJEMPLO },
      { nombre: 'motivo', queSeAnota: 'Qué pasó, para quien lo corrija.', ejemplo: 'El banco rechazó la cuenta: titular distinto' },
    ],
    ejemploTecleado: 'el pago PAG-2026-0007 falló porque el banco rechazó la cuenta',
    ejemploHablado: 'el pago siete no salió, el banco lo rechazó',
    erroresComunes: ['El pago no está en un lote.', 'El lote ya está cerrado o anulado.', 'Falta el motivo.'],
    relacionadas: ['lote_sacar_pago', 'pago_editar', 'pagos_aprobar'],
  },
  auditar: (a, d) => ({ entidadTipo: 'pago', entidadId: a.id, resumen: d ? { codigo: d.pago.codigo, estado: d.pago.estado, lote: d.lote.codigo } : undefined }),
  async ejecutar(a, ctx, tx) {
    const previo = await verPago(tx, ctx, a.id, propietarioDe(ctx));
    if (!previo) return noExistePago();
    if (!previo.loteId) return rechazo('conflicto', `${codigoDePago(previo.anio, previo.numero)} no está en un lote: solo falla un pago de un lote.`);
    const lote = await bloquearLote(tx, ctx, previo.loteId, propietarioDe(ctx));
    if (!lote) return noExisteLote();
    const pago = (await bloquearPagos(tx, ctx, [a.id], propietarioDe(ctx))).get(a.id);
    if (!pago) return noExistePago();
    const codigo = codigoDePago(pago.anio, pago.numero);
    const regla = puedeMarcarseFallido({ estado: lote.estado as EstadoDeLote }, { codigo, estado: pago.estado as EstadoDePago });
    if (!regla.ok) return rechazoDePago(regla);
    if (pago.loteId !== lote.id) return rechazo('conflicto', `${codigo} ya no está en ese lote: vuelve a intentarlo.`);
    if (!(await cambiarPago(tx, ctx, pago.id, 'en_lote', { estado: 'pendiente', aprobadores: [], aprobadoEn: null, loteId: null }))) return rechazo('conflicto', 'El pago cambió mientras se marcaba como fallido: vuelve a intentarlo.');
    await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: pago.id, loteId: lote.id, accion: 'fallo', estadoAnterior: 'en_lote', estadoNuevo: 'pendiente', motivo: a.motivo, datos: { lote: codigoDeLote(lote.anio, lote.numero), aprobacionesBorradas: pago.aprobadores.length } });
    const final = await ponerAlDiaElLote(tx, ctx, lote.id);
    return exito({ pago: await pagoComoDto(tx, ctx, pago.id, await leerConfig(tx, ctx)), lote: aLoteDto(final) });
  },
});
