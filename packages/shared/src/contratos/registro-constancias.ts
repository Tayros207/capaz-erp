import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { MEDIOS_DE_PAGO } from './registro.js';

// Constancia de cancelación: certifica que una cuenta por cobrar quedó pagada del todo. Es una foto de los pagos al
// emitirla: no se edita. Si después se anula un pago o cambia el total, la base la anula sola. Dinero en céntimos.

export const ESTADOS_DE_CONSTANCIA = ['vigente', 'anulada'] as const;

export const pagoDeConstanciaSchema = z.strictObject({
  codigo: z.string(),
  fecha: z.iso.date(),
  medio: z.enum(MEDIOS_DE_PAGO),
  montoCentimos: z.number().int(),
});
export type PagoDeConstanciaDto = z.infer<typeof pagoDeConstanciaSchema>;

/** Un cambio del total acordado (descuento, IGV, cantidad…): se muestra para que «pagado» no esconda una rebaja. */
export const ajusteDeConstanciaSchema = z.strictObject({
  fecha: z.iso.datetime(),
  montoCentimos: z.number().int(),
  motivo: z.string(),
});
export type AjusteDeConstanciaDto = z.infer<typeof ajusteDeConstanciaSchema>;

export const constanciaSchema = z.strictObject({
  id: z.string(),
  codigo: z.string(),
  deudaId: z.string(),
  deudaCodigo: z.string(),
  clienteNombre: z.string(),
  clienteDocumento: z.string().nullable(),
  concepto: z.string(),
  totalOriginalCentimos: z.number().int(),
  totalCentimos: z.number().int(),
  aFavorCentimos: z.number().int(),
  pagos: z.array(pagoDeConstanciaSchema),
  ajustes: z.array(ajusteDeConstanciaSchema),
  estado: z.enum(ESTADOS_DE_CONSTANCIA),
  emitidaEn: z.iso.datetime(),
  emitidaPorNombre: z.string().nullable(),
  anuladaEn: z.iso.datetime().nullable(),
  motivoAnulacion: z.string().nullable(),
});
export type ConstanciaDto = z.infer<typeof constanciaSchema>;

const deLaDeuda = z.strictObject({ deudaId: z.uuid() });

export const contratosDeRegistroConstancias = {
  constancia_emitir: contrato(deLaDeuda, z.strictObject({ constancia: constanciaSchema, yaExistia: z.boolean() })),
  constancias_listar: contrato(deLaDeuda, z.strictObject({ items: z.array(constanciaSchema) })),
} as const;
