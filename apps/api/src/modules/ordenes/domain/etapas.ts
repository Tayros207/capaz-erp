import { ESTADOS_CON_ETAPA_DE_PEDIDO, MAXIMO_DE_ETAPAS_ACTIVAS, type EstadoConEtapaDePedido, type EstadoDePedido } from '@capaz/shared';
import { NOMBRE_DE_ESTADO } from './estados.js';

// Etapas de producción de un pedido (docs/PLAN-TABLERO-DE-TRABAJO.md). Reglas puras: la base y las herramientas las aplican.
//  - Cada etapa pertenece a UN estado y el estado no se cambia después.
//  - Un pedido sin etapa (o con una que ya no le corresponde) está en la primera etapa activa de su estado (D4).
//  - Mover a otra etapa del mismo estado solo cambia la etapa; a otra de otro estado pasa por las reglas del estado.
//  - Cada estado conserva siempre al menos una etapa activa: sin ella sus pedidos no tendrían columna.

export type EtapaViva = { id: string; nombre: string; estado: EstadoConEtapaDePedido; posicion: number; activa: boolean };

/** Las etapas con que nace cada empresa (D3). Las reales de cada imprenta las pone el dueño en Ajustes. */
export const ETAPAS_POR_DEFECTO: ReadonlyArray<{ nombre: string; estado: EstadoConEtapaDePedido; posicion: number }> = [
  { nombre: 'Por empezar', estado: 'confirmado', posicion: 0 },
  { nombre: 'Diseño', estado: 'en_proceso', posicion: 0 },
  { nombre: 'Prueba de color', estado: 'en_proceso', posicion: 1 },
  { nombre: 'Impresión', estado: 'en_proceso', posicion: 2 },
  { nombre: 'Acabado', estado: 'en_proceso', posicion: 3 },
  { nombre: 'Listo para entregar', estado: 'listo', posicion: 0 },
  { nombre: 'Entregado', estado: 'entregado', posicion: 0 },
];

/** ¿Este estado del pedido se muestra en el tablero por etapas? */
export const estadoConEtapa = (estado: EstadoDePedido): estado is EstadoConEtapaDePedido => (ESTADOS_CON_ETAPA_DE_PEDIDO as readonly string[]).includes(estado);

const ORDEN_DE_ESTADO = new Map<string, number>(ESTADOS_CON_ETAPA_DE_PEDIDO.map((e, i) => [e, i]));

/** Del tablero: primero por estado (confirmado → entregado), luego por lugar y, a igual lugar, por nombre. */
export function ordenarEtapas<T extends { id: string; nombre: string; estado: string; posicion: number }>(etapas: readonly T[]): T[] {
  return [...etapas].sort(
    (a, b) =>
      (ORDEN_DE_ESTADO.get(a.estado) ?? 99) - (ORDEN_DE_ESTADO.get(b.estado) ?? 99) ||
      a.posicion - b.posicion ||
      a.nombre.localeCompare(b.nombre, 'es') ||
      a.id.localeCompare(b.id),
  );
}

/** Las etapas activas de un estado, en su orden. */
export const activasDeEstado = (etapas: readonly EtapaViva[], estado: EstadoDePedido): EtapaViva[] => ordenarEtapas(etapas.filter((e) => e.activa && e.estado === estado));

/**
 * La etapa en que está un pedido: la guardada si sigue activa y es de su estado; si no, la primera activa de su estado.
 * `null` si su estado no lleva etapas (borrador, cancelado) o la empresa aún no tiene ninguna para él.
 */
export function etapaEfectiva(estado: EstadoDePedido, etapaGuardadaId: string | null, etapas: readonly EtapaViva[]): EtapaViva | null {
  if (!estadoConEtapa(estado)) return null;
  const activas = activasDeEstado(etapas, estado);
  return activas.find((e) => e.id === etapaGuardadaId) ?? activas[0] ?? null;
}

export type Movimiento =
  | { ok: false; motivo: string }
  | { ok: true; accion: 'nada' }
  | { ok: true; accion: 'solo_etapa' }
  | { ok: true; accion: 'con_estado'; estadoNuevo: EstadoConEtapaDePedido };

/**
 * Qué pasa al llevar un pedido a una etapa. El permiso de avanzar entre estados (retroceso de un paso, entregado final) NO se
 * decide aquí: lo hace `comprobarAvance` al cambiar el estado, el mismo de `pedido_cambiar_estado`.
 */
export function planDeMovimiento(estado: EstadoDePedido, etapaActualId: string | null, destino: EtapaViva): Movimiento {
  if (!destino.activa) return { ok: false, motivo: `La etapa «${destino.nombre}» está archivada.` };
  if (estado === 'borrador') return { ok: false, motivo: 'Un borrador todavía no está en producción: confírmalo primero.' };
  if (estado === 'cancelado') return { ok: false, motivo: 'Un pedido cancelado ya no cambia de etapa.' };
  if (destino.estado !== estado) return { ok: true, accion: 'con_estado', estadoNuevo: destino.estado };
  if (destino.id === etapaActualId) return { ok: true, accion: 'nada' };
  if (estado === 'entregado') return { ok: false, motivo: 'Un pedido entregado ya no cambia de etapa.' };
  return { ok: true, accion: 'solo_etapa' };
}

/** Por qué no se puede archivar la etapa, o `null` si se puede. */
export function problemaParaArchivar(etapa: EtapaViva, etapas: readonly EtapaViva[]): string | null {
  if (!etapa.activa) return `La etapa «${etapa.nombre}» ya está archivada.`;
  if (activasDeEstado(etapas, etapa.estado).length <= 1) {
    return `«${etapa.nombre}» es la única etapa de los pedidos «${NOMBRE_DE_ESTADO[etapa.estado]}»: crea otra antes de archivarla, o los pedidos se quedarían sin columna.`;
  }
  return null;
}

/** La etapa que recibe a los pedidos de la que se archiva: la primera que queda de su estado. */
export const destinoAlArchivar = (etapa: EtapaViva, etapas: readonly EtapaViva[]): EtapaViva | null =>
  activasDeEstado(etapas, etapa.estado).find((e) => e.id !== etapa.id) ?? null;

/** ¿Hay lugar para otra etapa activa? */
export const hayLugarParaOtra = (etapas: readonly EtapaViva[]): boolean => etapas.filter((e) => e.activa).length < MAXIMO_DE_ETAPAS_ACTIVAS;

/**
 * El orden nuevo (ids) de las etapas activas de un estado al poner `id` en `lugar` (0 = primera). `id` puede ser nueva: entra
 * donde se pide. Un lugar mayor que el último la deja al final.
 */
export function ordenConEtapaEn(idsEnOrden: readonly string[], id: string, lugar: number | undefined): string[] {
  const resto = idsEnOrden.filter((x) => x !== id);
  const donde = lugar === undefined ? (idsEnOrden.includes(id) ? idsEnOrden.indexOf(id) : resto.length) : Math.min(lugar, resto.length);
  return [...resto.slice(0, donde), id, ...resto.slice(donde)];
}

/** Lo que queda en el historial del pedido: de qué etapa a cuál. */
export const notaDeCambioDeEtapa = (de: string | null, a: string): string => `${de === null ? 'Sin etapa' : `«${de}»`} → «${a}»`;
