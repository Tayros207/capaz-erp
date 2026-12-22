import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { archivoDeComprobanteSchema } from './pagos-lotes.js';
import { adelantoSchema, MEDIOS_DE_PAGO_AL_PERSONAL } from './personal.js';
import { pagoAlPersonalSchema } from './personal-pagos.js';

// Personal · pagos, segunda parte (0056): pagar a varios, devolver un adelanto en dinero, cambiarle la cuota o pausarlo,
// la foto del comprobante y el resumen de un período para el contador. Sigue siendo cuenta interna, no planilla.

const texto = (max: number) => z.string().trim().max(max);
const id = z.uuid();
const dia = z.iso.date();
const centimos = z.number().int().safe();
const medio = z.enum(MEDIOS_DE_PAGO_AL_PERSONAL);

export const MAXIMO_DE_PAGOS_A_VARIOS = 100;
/** Hasta cuántos días abarca el resumen (un año). */
export const MAXIMO_DE_DIAS_DEL_RESUMEN_DE_PAGOS = 366;
export const MAXIMO_DE_PAGOS_DEL_RESUMEN = 2000;

// --- Pagar a varios ---

export const pagarAVariosSchema = z
  .strictObject({
    colaboradorIds: z.array(id).min(1, { error: 'Elige al menos una persona.' }).max(MAXIMO_DE_PAGOS_A_VARIOS),
    fecha: dia.optional(),
  })
  .refine((v) => new Set(v.colaboradorIds).size === v.colaboradorIds.length, { error: 'Una persona aparece dos veces.', path: ['colaboradorIds'] });
export const variosPagadosSchema = z.strictObject({ pagos: z.array(pagoAlPersonalSchema), totalCentimos: z.number().int() });
export type VariosPagadosDto = z.infer<typeof variosPagadosSchema>;

// --- Adelantos: cuota, pausa y devolución en dinero ---

export const ajustarAdelantoSchema = z
  .strictObject({
    id,
    /** Cuánto descontar por pago; `null` = todo lo que falta en el siguiente pago. */
    cuotaCentimos: centimos.min(1, { error: 'La cuota debe ser mayor que cero.' }).nullable().optional(),
    pausado: z.boolean().optional(),
  })
  .refine((v) => v.cuotaCentimos !== undefined || v.pausado !== undefined, { error: 'Indica la cuota nueva o si se pausa.' });

export const devolucionDeAdelantoSchema = z.strictObject({
  id: z.string(),
  adelantoId: z.string(),
  adelantoCodigo: z.string(),
  montoCentimos: z.number().int(),
  fecha: z.iso.date(),
  medioDePago: medio,
  nota: z.string().nullable(),
  anulada: z.boolean(),
  anuladoEn: z.iso.datetime().nullable(),
  motivoAnulacion: z.string().nullable(),
  creadoPor: z.string(),
  creadoEn: z.iso.datetime(),
});
export type DevolucionDeAdelantoDto = z.infer<typeof devolucionDeAdelantoSchema>;

export const registrarDevolucionSchema = z.strictObject({
  adelantoId: id,
  montoCentimos: centimos.min(1, { error: 'El monto debe ser mayor que cero.' }),
  fecha: dia.optional(),
  medioDePago: medio.default('efectivo'),
  nota: texto(300).nullish(),
});
export const devolucionRegistradaSchema = z.strictObject({ devolucion: devolucionDeAdelantoSchema, adelanto: adelantoSchema });
export type DevolucionRegistradaDto = z.infer<typeof devolucionRegistradaSchema>;

// --- Comprobante del pago ---

export const comprobanteDePagoAlPersonalSchema = z.strictObject({ nombre: z.string(), dataUrl: z.string(), subidoEn: z.iso.datetime() });

// --- Resumen de un período ---

export const resumenDePagosAlPersonalSchema = z.strictObject({
  desde: z.iso.date(),
  hasta: z.iso.date(),
  /** Pagos marcados como pagados con fecha de pago en el rango. */
  pagos: z.strictObject({ cantidad: z.number().int(), baseCentimos: z.number().int(), extrasCentimos: z.number().int(), descuentosCentimos: z.number().int(), entregadoCentimos: z.number().int() }),
  /** Adelantos entregados en el rango (no anulados). */
  adelantos: z.strictObject({ cantidad: z.number().int(), totalCentimos: z.number().int() }),
  /** Devoluciones de adelanto recibidas en el rango (no anuladas). */
  devoluciones: z.strictObject({ cantidad: z.number().int(), totalCentimos: z.number().int() }),
  /** Lo que salió para el personal: lo entregado en pagos más los adelantos, menos lo devuelto. */
  salioCentimos: z.number().int(),
  porMedio: z.array(z.strictObject({ medio, centimos: z.number().int() })),
  porPersona: z.array(
    z.strictObject({
      colaboradorId: z.string(),
      nombre: z.string(),
      documento: z.string().nullable(),
      pagos: z.number().int(),
      baseCentimos: z.number().int(),
      extrasCentimos: z.number().int(),
      descuentosCentimos: z.number().int(),
      entregadoCentimos: z.number().int(),
    }),
  ),
  /** Los pagos del rango, del más antiguo al más reciente (para la hoja de cálculo del contador). */
  filas: z.array(pagoAlPersonalSchema),
  /** `false` si hay más pagos que el tope: acorta el rango. */
  completo: z.boolean(),
});
export type ResumenDePagosAlPersonalDto = z.infer<typeof resumenDePagosAlPersonalSchema>;

const rangoSchema = z
  .strictObject({ desde: dia, hasta: dia })
  .refine((v) => v.desde <= v.hasta, { error: 'El período empieza antes de terminar.', path: ['hasta'] })
  .refine((v) => (Date.parse(v.hasta) - Date.parse(v.desde)) / 86_400_000 < MAXIMO_DE_DIAS_DEL_RESUMEN_DE_PAGOS, { error: 'El resumen abarca como máximo un año.', path: ['hasta'] });

export const contratosDePersonalPagosControl = {
  pagos_personal_pagar_varios: contrato(pagarAVariosSchema, variosPagadosSchema),
  adelanto_ajustar: contrato(ajustarAdelantoSchema, adelantoSchema),
  adelanto_devolucion_registrar: contrato(registrarDevolucionSchema, devolucionRegistradaSchema),
  adelanto_devolucion_anular: contrato(z.strictObject({ id, motivo: texto(300).min(1, { error: 'Indica el motivo.' }) }), devolucionRegistradaSchema),
  adelanto_devoluciones_listar: contrato(z.strictObject({ adelantoId: id }), z.strictObject({ items: z.array(devolucionDeAdelantoSchema) })),
  pago_personal_comprobante_guardar: contrato(z.strictObject({ id, archivo: archivoDeComprobanteSchema }), pagoAlPersonalSchema),
  pago_personal_comprobante_ver: contrato(z.strictObject({ id }), z.strictObject({ archivo: comprobanteDePagoAlPersonalSchema.nullable() })),
  pagos_personal_resumen: contrato(rangoSchema, resumenDePagosAlPersonalSchema),
} as const;

// Sin persona: Dinero solo necesita el adelanto, el monto, el día y el medio.
export const eventosDePersonalPagosControl = {
  'adelanto.devuelto': z.strictObject({ devolucionId: z.string(), adelantoId: z.string(), codigo: z.string(), montoCentimos: z.number().int(), fecha: z.iso.date(), medioDePago: medio }),
  'adelanto.devolucion_anulada': z.strictObject({ devolucionId: z.string(), codigo: z.string() }),
} as const;
