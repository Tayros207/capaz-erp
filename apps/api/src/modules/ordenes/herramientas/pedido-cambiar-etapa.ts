import { rechazo } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { etapaEfectiva, notaDeCambioDeEtapa, planDeMovimiento } from '../domain/etapas.js';
import { comoEtapaViva, listarEtapas, verEtapa } from '../repositories/etapas.repository.js';
import { actualizarPedido, registrarEvento, verPedido } from '../repositories/pedidos.repository.js';
import { ID, MODULO, NO_EXISTE, alcanceDePedidos, auditarPedido, estadoDe, responderPedido } from './comunes.js';
import { avanzarEstado } from './pedidos-avance.js';

// Llevar un pedido a otra etapa de producción (lo que hace el tablero al arrastrar una tarjeta).

export const pedidoCambiarEtapa = definirHerramienta('pedido_cambiar_etapa', {
  modulo: MODULO,
  permiso: 'ordenes:editar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Mover un pedido de etapa',
    paraQueSirve:
      'Lleva un pedido a otra etapa de producción. Si la etapa es del mismo estado, solo cambia la etapa; si es de otro estado, el pedido también cambia de estado con las mismas reglas de «Cambiar el estado» (solo se retrocede un paso y entregado es el final). Todo queda en su historial.',
    cuandoUsarla: 'Cuando el trabajo pasa de diseño a impresión, de impresión a acabado, o se termina.',
    campos: [ID, { nombre: 'etapaId', queSeAnota: 'Identificador de la etapa de destino.', ejemplo: '0192f0c4-7b1e-7000-8000-000000000002' }],
    ejemploTecleado: 'pasar el pedido PED-PRI-2026-0007 a impresión',
    ejemploHablado: 'el pedido siete ya va a impresión',
    erroresComunes: ['La etapa está archivada o no existe.', 'Un pedido entregado o cancelado ya no cambia de etapa.', 'Un borrador primero se confirma.'],
    relacionadas: ['pedido_etapas_listar', 'pedido_cambiar_estado'],
  },
  auditar: auditarPedido,
  async ejecutar(args, ctx, tx) {
    // Primero la etapa y luego el pedido: archivar una etapa toma los mismos candados en ese orden y no se traban entre sí.
    const destino = await verEtapa(tx, ctx, args.etapaId, 'compartir');
    if (!destino) return rechazo('no_encontrado', 'No existe esa etapa.');
    const actual = await verPedido(tx, ctx, args.id, { alcance: alcanceDePedidos(ctx), bloquear: true });
    if (!actual) return rechazo('no_encontrado', NO_EXISTE);
    const estado = estadoDe(actual);
    const desde = etapaEfectiva(estado, actual.etapaId, (await listarEtapas(tx, ctx)).map(comoEtapaViva));
    const plan = planDeMovimiento(estado, desde?.id ?? null, comoEtapaViva(destino));
    if (!plan.ok) return rechazo('conflicto', plan.motivo);
    if (plan.accion === 'nada') return responderPedido(tx, ctx, actual.id);
    if (plan.accion === 'con_estado') {
      const paso = await avanzarEstado(tx, ctx, actual, plan.estadoNuevo, destino.id);
      if (!paso.ok) return rechazo('conflicto', paso.motivo);
    } else {
      await actualizarPedido(tx, ctx, actual.id, { etapaId: destino.id });
    }
    await registrarEvento(tx, ctx, actual.id, { tipo: 'etapa', nota: notaDeCambioDeEtapa(desde?.nombre ?? null, destino.nombre) });
    return responderPedido(tx, ctx, actual.id);
  },
});
