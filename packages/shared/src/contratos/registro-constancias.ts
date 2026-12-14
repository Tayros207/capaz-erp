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

/** Una línea del trabajo pagado, con su ficha, como estaba al emitir. */
export const lineaDeTrabajoSchema = z.strictObject({
  descripcion: z.string(),
  unidad: z.string(),
  cantidadMilesimas: z.number().int(),
  precioUnitarioMilesimas: z.number().int(),
  importeCentimos: z.number().int(),
  material: z.string().nullable(),
  medida: z.string().nullable(),
  colores: z.string().nullable(),
  acabado: z.string().nullable(),
});
export type LineaDeTrabajoDto = z.infer<typeof lineaDeTrabajoSchema>;

/** El pedido u orden que se pagó: sus líneas y sus totales (los importes incluyen el IGV). */
export const trabajoDeConstanciaSchema = z.strictObject({
  lineas: z.array(lineaDeTrabajoSchema),
  subtotalCentimos: z.number().int(),
  igvCentimos: z.number().int(),
  igvPorcentaje: z.number().int(),
  totalCentimos: z.number().int(),
});
export type TrabajoDeConstanciaDto = z.infer<typeof trabajoDeConstanciaSchema>;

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
  /** `null` en las cuentas anotadas a mano (basta su concepto) y en las constancias emitidas antes de 0049. */
  trabajo: trabajoDeConstanciaSchema.nullable(),
  estado: z.enum(ESTADOS_DE_CONSTANCIA),
  emitidaEn: z.iso.datetime(),
  emitidaPorNombre: z.string().nullable(),
  anuladaEn: z.iso.datetime().nullable(),
  motivoAnulacion: z.string().nullable(),
});
export type ConstanciaDto = z.infer<typeof constanciaSchema>;

const deLaDeuda = z.strictObject({ deudaId: z.uuid() });

export const contratosDeRegistroConstancias = {
  /** `reemitir`: anula la vigente y saca otra con número nuevo (cambió un dato del cliente o del trabajo). */
  constancia_emitir: contrato(z.strictObject({ deudaId: z.uuid(), reemitir: z.boolean().optional() }), z.strictObject({ constancia: constanciaSchema, yaExistia: z.boolean() })),
  /** `descuadre`: por qué la vigente ya no se puede entregar (su pedido u orden cambió y la cuenta todavía no), o `null`. */
  constancias_listar: contrato(deLaDeuda, z.strictObject({ items: z.array(constanciaSchema), descuadre: z.string().nullable() })),
} as const;
