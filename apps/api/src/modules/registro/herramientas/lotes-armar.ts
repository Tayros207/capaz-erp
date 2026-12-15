import { exito, rechazo, type LoteDePagoDto } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { evaluarArmado } from '../domain/pagos-lotes.js';
import { comprometidoEnLotesDelDia, crearLote } from '../repositories/lotes-de-pago.repository.js';
import { bloquearConfig } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { bloquearPagos, cambiarPago, type PagoCompleto } from '../repositories/pagos.repository.js';
import { ID_DE_EJEMPLO, MODULO, propietarioDe } from './comun.js';
import { resolverCuenta } from './guardar-movimiento.js';
import { comoPagosParaArmar, loteComoDto, pagosDelLoteComoDtos } from './lotes-comun.js';
import { ID_DE_PAGO_DE_EJEMPLO } from './pagos-comun.js';

// Armar un lote (§5.4). Junta pagos aprobados de una sola moneda para pagarlos en el banco en un solo momento. Vuelve a comprobar
// la cuenta de destino de cada pago (pudo inactivarse después de aprobar) y el máximo por día. Solo anota de qué cuenta se paga:
// alias, banco y las últimas 4 cifras; nunca un número completo ni claves del banco.

type Armado = { lote: LoteDePagoDto; pagos: Awaited<ReturnType<typeof pagosDelLoteComoDtos>> };

export const loteArmar = definirHerramienta('lote_armar', {
  modulo: MODULO,
  permiso: 'registro:pagos_ejecutar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Armar un lote de pagos',
    paraQueSirve: 'Junta pagos aprobados, todos de una misma moneda, en un lote para pagarlos en el banco en un solo momento. Los pagos pasan a «en lote». Comprueba de nuevo que la cuenta de cada proveedor siga verificada y que el lote no pase el máximo por día. Anota de qué cuenta se paga solo con su alias, el banco y las últimas 4 cifras: nunca el número completo.',
    cuandoUsarla: 'Cuando llega la hora de pago del día (por ejemplo, la mañana o la tarde) y hay pagos aprobados que salen juntos.',
    campos: [
      { nombre: 'pagoIds', queSeAnota: 'Los pagos aprobados que van en el lote, de 1 a 50.', ejemplo: `["${ID_DE_PAGO_DE_EJEMPLO}"]` },
      { nombre: 'cuentaId', queSeAnota: 'La cuenta de Dinero de la que saldrá lo que se pague (opcional: la principal).', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'cuentaPagadoraAlias', queSeAnota: 'Nombre corto de la cuenta del banco con la que se paga (opcional; sin números de cuenta).', ejemplo: 'BCP soles empresa' },
      { nombre: 'cuentaPagadoraBanco', queSeAnota: 'bcp, interbank, bbva, scotiabank, nacion, yape, plin u otro (opcional).', ejemplo: 'bcp' },
      { nombre: 'cuentaPagadoraUltimos4', queSeAnota: 'Las últimas 4 cifras de esa cuenta (opcional).', ejemplo: '4821' },
    ],
    ejemploTecleado: 'armar un lote con los pagos aprobados de hoy, pagando desde la cuenta BCP ···4821',
    ejemploHablado: 'arma el lote de la mañana con lo aprobado',
    erroresComunes: ['Solo entran pagos aprobados, de una misma moneda.', 'La cuenta de destino de un pago ya no está verificada: elige otra y vuelve a aprobarlo.', 'El lote pasa el máximo por día de la moneda.', 'Un pago no existe o es de otra empresa.'],
    relacionadas: ['lote_exportar', 'lote_ver', 'lote_sacar_pago', 'lote_anular', 'pagos_listar'],
  },
  auditar: (_a, d: Armado | null) => ({ entidadTipo: 'lote', entidadId: d?.lote.id, resumen: d ? { codigo: d.lote.codigo, pagos: d.pagos.length, totalCentimos: d.lote.totalCentimos } : undefined }),
  async ejecutar(a, ctx, tx) {
    // Primero la configuración (bloqueada): quienes arman lotes de la empresa se turnan y el máximo por día no se pasa por una carrera.
    const config = await bloquearConfig(tx, ctx);
    const pagos = await bloquearPagos(tx, ctx, a.pagoIds, propietarioDe(ctx));
    const elegidos = a.pagoIds.map((id) => pagos.get(id));
    if (elegidos.some((p) => !p)) return rechazo('no_encontrado', 'No existe alguno de esos pagos.');
    const lista = elegidos as PagoCompleto[];
    const caja = a.cuentaId ? await resolverCuenta(tx, ctx, a.cuentaId) : null;
    if (caja && !caja.ok) return caja;
    const hoy = await hoyDeLaEmpresa(tx);
    const moneda = lista[0]!.moneda as 'PEN';
    const regla = evaluarArmado({
      pagos: await comoPagosParaArmar(tx, ctx, lista),
      limites: config.limites[moneda],
      comprometidoEnLotesDelDiaCentimos: await comprometidoEnLotesDelDia(tx, ctx, moneda, hoy.dia),
    });
    if (!regla.ok) return rechazo(regla.codigo, regla.mensaje);
    const loteId = await crearLote(tx, ctx, {
      anio: hoy.anio,
      fecha: hoy.dia,
      moneda: regla.moneda,
      totalCentimos: regla.totalCentimos,
      cuentaId: caja?.cuenta.id ?? null,
      cuentaPagadoraAlias: a.cuentaPagadoraAlias ?? caja?.cuenta.nombre ?? null,
      cuentaPagadoraBanco: a.cuentaPagadoraBanco ?? null,
      cuentaPagadoraUltimos4: a.cuentaPagadoraUltimos4 ?? null,
    });
    const dto = await loteComoDto(tx, ctx, loteId);
    for (const p of lista) {
      if (!(await cambiarPago(tx, ctx, p.id, 'aprobado', { estado: 'en_lote', loteId }))) return rechazo('conflicto', 'Un pago cambió mientras se armaba el lote: vuelve a intentarlo.');
      await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: p.id, loteId, accion: 'en_lote', estadoAnterior: 'aprobado', estadoNuevo: 'en_lote', datos: { lote: dto.codigo, montoCentimos: p.montoCentimos } });
    }
    await anotarEvento(tx, ctx, { entidad: 'lote', loteId, accion: 'lote_armado', estadoNuevo: 'armado', datos: { lote: dto.codigo, pagos: lista.length, totalCentimos: regla.totalCentimos, moneda: regla.moneda, cuentaPagadoraUltimos4: a.cuentaPagadoraUltimos4 ?? null } });
    // Lo que el lote cuenta (pagos y total) se lee de nuevo ahora que los pagos ya están dentro.
    const final = await loteComoDto(tx, ctx, loteId);
    return exito<Armado>({ lote: final, pagos: await pagosDelLoteComoDtos(tx, ctx, loteId, config) });
  },
});

