import type { EstadoDePedido } from '@capaz/shared';
import { emitir } from '../../../core/eventos/emisor.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import type { ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import { comprobarAvance, type Paso } from '../domain/estados.js';
import { codigoDePedido } from '../domain/pedido.js';
import { actualizarPedido, registrarEvento, type Pedido } from '../repositories/pedidos.repository.js';
import { estadoDe } from './comunes.js';

/**
 * El único camino por el que un pedido ya confirmado cambia de estado: comprueba el paso (`comprobarAvance`), escribe el estado,
 * deja el evento `estado` en el historial y, al entregar, emite `pedido.entregado`. Lo usan `pedido_cambiar_estado` y
 * `pedido_cambiar_etapa`: nadie más escribe el estado de un avance. `pedido` debe venir bloqueado (`verPedido` con `bloquear`)
 * y dentro de la transacción de la herramienta. `etapaId` es la etapa a la que llega (de ese estado); sin ella, el pedido queda
 * en la primera de su estado nuevo.
 */
export async function avanzarEstado(tx: Transaccion, ctx: ContextoDeHerramienta, actual: Pedido, estadoNuevo: EstadoDePedido, etapaId?: string): Promise<Paso> {
  const de = estadoDe(actual);
  const paso = comprobarAvance(de, estadoNuevo);
  if (!paso.ok) return paso;
  const entregado = estadoNuevo === 'entregado';
  await actualizarPedido(tx, ctx, actual.id, { estado: estadoNuevo, entregadoAhora: entregado, ...(etapaId && { etapaId }) });
  await registrarEvento(tx, ctx, actual.id, { tipo: 'estado', estadoAnterior: de, estadoNuevo });
  if (entregado) {
    await emitir(tx, 'pedido.entregado', { id: actual.id, codigo: codigoDePedido(actual.serie, actual.anio, actual.numero), clienteId: actual.clienteId });
  }
  return paso;
}
