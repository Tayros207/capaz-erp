import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { pedidoCompletoSchema } from './ordenes.js';

// Etapas de producción de los pedidos (0052; docs/PLAN-TABLERO-DE-TRABAJO.md). Los estados del pedido son seis y fijos;
// las etapas son los pasos finos de cada empresa y cada una pertenece a UN estado (confirmado, en proceso, listo o entregado).
// Un pedido sin etapa cae en la primera etapa activa de su estado (D4): ninguno desaparece del tablero.

/** Estados que tienen etapas: el borrador y el cancelado no están en el tablero. */
export const ESTADOS_CON_ETAPA_DE_PEDIDO = ['confirmado', 'en_proceso', 'listo', 'entregado'] as const;
export type EstadoConEtapaDePedido = (typeof ESTADOS_CON_ETAPA_DE_PEDIDO)[number];

export const MAXIMO_DE_NOMBRE_DE_ETAPA = 60;
/** Tope de etapas activas por empresa: sirve de freno, un tablero con más columnas no se lee. */
export const MAXIMO_DE_ETAPAS_ACTIVAS = 40;

export const etapaDePedidoSchema = z.strictObject({
  id: z.string(),
  nombre: z.string(),
  estado: z.enum(ESTADOS_CON_ETAPA_DE_PEDIDO),
  /** Lugar entre las etapas de su estado, desde 0. */
  posicion: z.number().int(),
  activa: z.boolean(),
});
export type EtapaDePedidoDto = z.infer<typeof etapaDePedidoSchema>;

export const listarEtapasDePedidoSchema = z.strictObject({
  /** Sin indicar, solo las activas. */
  incluirArchivadas: z.boolean().default(false),
});

const nombreDeEtapa = z
  .string()
  .trim()
  .min(1, { error: 'Escribe el nombre de la etapa.' })
  .max(MAXIMO_DE_NOMBRE_DE_ETAPA, { error: 'El nombre de la etapa admite hasta 60 letras.' })
  .refine((t) => !t.includes('\u0000'), { error: 'El nombre tiene un carácter que no se admite.' });

/**
 * Crea (sin `id`: lleva nombre y estado) o corrige (con `id`: nombre y/o lugar). El estado de una etapa no se cambia
 * después: los pedidos que están en ella dejarían de corresponder; se crea otra y se archiva la vieja.
 */
export const guardarEtapaDePedidoSchema = z
  .strictObject({
    id: z.uuid().optional(),
    nombre: nombreDeEtapa.optional(),
    estado: z.enum(ESTADOS_CON_ETAPA_DE_PEDIDO).optional(),
    /** Lugar entre las etapas activas de su estado (0 = la primera). Sin indicar, al final al crear y sin cambio al corregir. */
    posicion: z.number().int().min(0).max(MAXIMO_DE_ETAPAS_ACTIVAS).optional(),
  })
  .refine((v) => v.id !== undefined || (v.nombre !== undefined && v.estado !== undefined), { error: 'Para crear una etapa indica su nombre y su estado.' })
  .refine((v) => v.id === undefined || v.nombre !== undefined || v.posicion !== undefined, { error: 'Indica el nombre nuevo o el lugar de la etapa.' });

export const archivarEtapaDePedidoSchema = z.strictObject({ id: z.uuid() });

export const etapaArchivadaSchema = z.strictObject({
  etapa: etapaDePedidoSchema,
  /** La etapa a la que pasaron los pedidos abiertos que estaban en ella (la primera que queda de su estado). */
  destino: etapaDePedidoSchema,
  pedidosMovidos: z.number().int(),
});

export const cambiarEtapaDePedidoSchema = z.strictObject({ id: z.uuid(), etapaId: z.uuid() });

export const contratosDeEtapas = {
  pedido_etapas_listar: contrato(listarEtapasDePedidoSchema, z.strictObject({ items: z.array(etapaDePedidoSchema) })),
  pedido_etapa_guardar: contrato(guardarEtapaDePedidoSchema, etapaDePedidoSchema),
  pedido_etapa_archivar: contrato(archivarEtapaDePedidoSchema, etapaArchivadaSchema),
  pedido_cambiar_etapa: contrato(cambiarEtapaDePedidoSchema, pedidoCompletoSchema),
} as const;

export const eventosDeEtapas = {} as const;
