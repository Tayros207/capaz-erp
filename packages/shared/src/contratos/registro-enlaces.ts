import { z } from 'zod';
import { contrato } from '../herramientas.js';

// De un comprobante de compra a lo que lo completa: su pago (egreso o deuda) y su entrada al almacén. Todos los enlaces
// guardan el mismo par: `ORIGEN_COMPROBANTE` y el `primeroId` del comprobante, que no cambia aunque se corrija.
// Este archivo NO importa `registro.ts`; `registro.ts` lo incorpora.

export const ORIGEN_COMPROBANTE = 'comprobante';
/** El `origenRef` del egreso con que se pagó una compra al contado. */
export const referenciaDeComprobante = (primeroId: string): string => `${ORIGEN_COMPROBANTE}:${primeroId}`;

const entero = z.number().int();

export const pagoDeCompraSchema = z.strictObject({
  /** `egreso`: se pagó al contado. `deuda`: quedó por pagar y ya entró en Pagos. */
  clase: z.enum(['egreso', 'deuda']),
  id: z.string(),
  codigo: z.string(),
  fecha: z.iso.date(),
  montoCentimos: entero,
  /** Lo ya pagado: todo si fue al contado; lo abonado si es una deuda. */
  pagadoCentimos: entero,
  saldoCentimos: entero,
  venceEn: z.iso.date().nullable(),
});
export type PagoDeCompraDto = z.infer<typeof pagoDeCompraSchema>;

export const enlacesDeComprobanteSchema = z.strictObject({
  comprobanteId: z.string(),
  primeroId: z.string(),
  /** `null`: la compra todavía no tiene su pago anotado. */
  pago: pagoDeCompraSchema.nullable(),
});
export type EnlacesDeComprobanteDto = z.infer<typeof enlacesDeComprobanteSchema>;

export const contratosDeRegistroEnlaces = {
  comprobante_enlaces_ver: contrato(z.strictObject({ id: z.uuid() }), enlacesDeComprobanteSchema),
} as const;
