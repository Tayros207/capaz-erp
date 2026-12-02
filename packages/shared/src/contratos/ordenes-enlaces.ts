import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { ESTADOS_DE_ENLACE } from './cotizador-enlaces.js';

// Enlace de seguimiento de un pedido: el cliente ve en qué va su trabajo sin entrar al sistema (sin precios). El token
// completo solo viaja en la respuesta de `pedido_enlace_generar`; después en la base queda únicamente su sha256.

export const DIAS_DE_SEGUIMIENTO_POR_DEFECTO = 90;

export const enlaceDePedidoSchema = z.strictObject({
  id: z.string(),
  pedidoId: z.string(),
  estado: z.enum(ESTADOS_DE_ENLACE),
  venceEn: z.iso.datetime(),
  revocadoEn: z.iso.datetime().nullable(),
  vistas: z.number().int(),
  ultimaVistaEn: z.iso.datetime().nullable(),
  creadoEn: z.iso.datetime(),
});
export type EnlaceDePedidoDto = z.infer<typeof enlaceDePedidoSchema>;

export const contratosDeOrdenesEnlaces = {
  pedido_enlace_generar: contrato(
    z.strictObject({ id: z.uuid(), diasDeVigencia: z.number().int().min(1, { error: 'Mínimo 1 día.' }).max(365, { error: 'Máximo 365 días.' }).default(DIAS_DE_SEGUIMIENTO_POR_DEFECTO) }),
    z.strictObject({
      enlace: enlaceDePedidoSchema,
      /** El enlace completo: se muestra una sola vez, no se puede volver a ver. */
      url: z.string(),
      codigo: z.string(),
    }),
  ),
  pedido_enlaces_listar: contrato(z.strictObject({ pedidoId: z.uuid() }), z.strictObject({ items: z.array(enlaceDePedidoSchema) })),
  pedido_enlace_revocar: contrato(z.strictObject({ id: z.uuid() }), enlaceDePedidoSchema),
} as const;
