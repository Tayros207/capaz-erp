import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { listadoSchema, paginaSchema } from '../listado.js';
import { ACCIONES_DE_PAGO, BANCOS_DE_PAGO, ENTIDADES_DE_EVENTO_DE_PAGO, ESTADOS_DE_LOTE_DE_PAGO, eventoDePagoSchema, MAXIMO_DE_PAGOS_POR_ACCION, MONEDAS_DE_PAGO, pagoSchema } from './pagos.js';
import { MEDIOS_DE_PAGO } from './registro.js';

// Lotes de pago, marcar pagado o fallido, comprobantes, resumen e historial (etapa P3 de docs/PLAN-PAGOS-EN-DINERO.md).
// Un lote junta pagos aprobados para pagarlos en el banco en un solo momento. El sistema prepara y registra: nunca mueve dinero
// por sí solo ni guarda claves del banco. Dinero siempre en céntimos enteros; los días (`AAAA-MM-DD`) son el día de la empresa.

// --- Constantes ---

export const TIPOS_DE_COMPROBANTE_DE_PAGO = ['factura', 'comprobante'] as const;
export type TipoDeComprobanteDePago = (typeof TIPOS_DE_COMPROBANTE_DE_PAGO)[number];
/** Igual que la restricción de la tabla y que el logo de la empresa: el archivo viaja como `data:` de hasta 150 000 caracteres. */
export const MAXIMO_DE_ARCHIVO_DE_COMPROBANTE = 150_000;
export const MAXIMO_DE_NOMBRE_DE_ARCHIVO = 120;
export const MAXIMO_DE_NUMERO_DE_OPERACION = 60;
export const MAXIMO_DE_ALIAS_DE_CUENTA_PAGADORA = 60;
/** Cuántos hechos trae `lote_ver`. */
export const MAXIMO_DE_EVENTOS_EN_LOTE_VER = 50;
export const FORMATO_DE_ARCHIVO_DE_COMPROBANTE = /^data:(image\/(png|jpeg|webp)|application\/pdf);base64,[A-Za-z0-9+/]+={0,2}$/;

const texto = (max: number) => z.string().trim().max(max);
const dia = z.iso.date();
const motivo = texto(300).min(1, { error: 'Indica el motivo.' });
const idsDePagos = z
  .array(z.uuid())
  .min(1, { error: 'Elige al menos un pago.' })
  .max(MAXIMO_DE_PAGOS_POR_ACCION, { error: `Un lote lleva hasta ${MAXIMO_DE_PAGOS_POR_ACCION} pagos.` })
  .refine((v) => new Set(v).size === v.length, { error: 'Un pago está repetido en la lista.' });

// --- Archivos y comprobantes ---

/** El archivo de un comprobante: PNG, JPEG, WebP o PDF como `data:` en base 64 (sin SVG ni direcciones externas). */
export const archivoDeComprobanteSchema = z.strictObject({
  nombre: texto(MAXIMO_DE_NOMBRE_DE_ARCHIVO).min(1, { error: 'Indica el nombre del archivo.' }),
  dataUrl: z
    .string()
    .max(MAXIMO_DE_ARCHIVO_DE_COMPROBANTE, { error: 'El archivo es demasiado grande: hasta 150 000 caracteres (una foto más liviana o un PDF más corto).' })
    .regex(FORMATO_DE_ARCHIVO_DE_COMPROBANTE, { error: 'El archivo debe ser PNG, JPEG, WebP o PDF en formato data:…;base64,…' })
    .refine((v) => (v.length - v.indexOf(',') - 1) % 4 === 0, { error: 'El archivo no está bien codificado en base 64.' }),
});
export type ArchivoDeComprobante = z.infer<typeof archivoDeComprobanteSchema>;

const numeroDeOperacion = texto(MAXIMO_DE_NUMERO_DE_OPERACION).min(1, { error: 'Indica el número de operación.' });
const faltaPrueba = { error: 'Indica el número de operación, el archivo del comprobante o ambos.' };

export const comprobanteDePagoSchema = z.strictObject({
  id: z.string(),
  pagoId: z.string(),
  tipo: z.enum(TIPOS_DE_COMPROBANTE_DE_PAGO),
  numeroDeOperacion: z.string().nullable(),
  archivoNombre: z.string().nullable(),
  /** `image/png`, `image/jpeg`, `image/webp` o `application/pdf`. */
  archivoTipo: z.string().nullable(),
  archivoCaracteres: z.number().int().nullable(),
  /** El archivo completo: solo con `incluirArchivo` y para quien puede pagar o aprobar; si no, `null`. */
  archivoDataUrl: z.string().nullable(),
  subidoPor: z.string(),
  subidoEn: z.iso.datetime(),
});
export type ComprobanteDePagoDto = z.infer<typeof comprobanteDePagoSchema>;

export const subirComprobanteSchema = z
  .strictObject({
    pagoId: z.uuid(),
    tipo: z.enum(TIPOS_DE_COMPROBANTE_DE_PAGO, { error: 'El tipo es factura o comprobante.' }),
    numeroDeOperacion: numeroDeOperacion.optional(),
    archivo: archivoDeComprobanteSchema.optional(),
  })
  .refine((v) => v.numeroDeOperacion !== undefined || v.archivo !== undefined, faltaPrueba);

export const verComprobantesSchema = z.strictObject({
  pagoId: z.uuid(),
  /** Sin él, solo los datos del comprobante (el archivo pesa hasta 150 KB cada uno). */
  incluirArchivo: z.boolean().default(false),
});

// --- Lotes ---

export const cuentaPagadoraSchema = z.strictObject({
  alias: z.string().nullable(),
  banco: z.string().nullable(),
  /** Las últimas cifras (hasta 4). Nunca el número completo ni claves del banco. */
  ultimos4: z.string().nullable(),
});

export const loteDePagoSchema = z.strictObject({
  id: z.string(),
  /** `LOT-2026-0001`. */
  codigo: z.string(),
  numero: z.number().int(),
  anio: z.number().int(),
  fecha: z.string(),
  estado: z.enum(ESTADOS_DE_LOTE_DE_PAGO),
  moneda: z.enum(MONEDAS_DE_PAGO),
  /** Suma de los pagos que hoy están en el lote o ya se pagaron con él. */
  totalCentimos: z.number().int(),
  /** Pagos en el lote o ya pagados con él (los sacados o fallidos ya no cuentan). */
  cantidadDePagos: z.number().int(),
  cantidadPagados: z.number().int(),
  totalPagadoCentimos: z.number().int(),
  /** La cuenta de Dinero de la que sale lo que se paga con este lote. */
  cuentaId: z.string().nullable(),
  cuentaNombre: z.string().nullable(),
  cuentaPagadora: cuentaPagadoraSchema,
  exportadoPor: z.string().nullable(),
  exportadoEn: z.iso.datetime().nullable(),
  cerradoEn: z.iso.datetime().nullable(),
  anuladoPor: z.string().nullable(),
  anuladoEn: z.iso.datetime().nullable(),
  motivoAnulacion: z.string().nullable(),
  creadoPor: z.string(),
  creadoEn: z.iso.datetime(),
});
export type LoteDePagoDto = z.infer<typeof loteDePagoSchema>;

export const loteConPagosSchema = z.strictObject({ lote: loteDePagoSchema, pagos: z.array(pagoSchema) });
export const loteConHistorialSchema = z.strictObject({ lote: loteDePagoSchema, pagos: z.array(pagoSchema), eventos: z.array(eventoDePagoSchema) });

export const armarLoteSchema = z.strictObject({
  pagoIds: idsDePagos,
  /** La cuenta de Dinero de la que saldrá el dinero al marcar cada pago como pagado (sin indicar: la principal). */
  cuentaId: z.uuid().optional(),
  /** Con qué cuenta se paga en el banco, solo para reconocerla: un nombre corto, el banco y las últimas 4 cifras. */
  cuentaPagadoraAlias: texto(MAXIMO_DE_ALIAS_DE_CUENTA_PAGADORA)
    .min(1, { error: 'Indica el alias de la cuenta pagadora.' })
    .refine((v) => !/\d{8,}/.test(v.replace(/[\s-]/g, '')), { error: 'El alias no lleva números de cuenta: solo un nombre corto.' })
    .optional(),
  cuentaPagadoraBanco: z.enum(BANCOS_DE_PAGO, { error: 'Ese banco no existe en la lista.' }).optional(),
  cuentaPagadoraUltimos4: z.string().regex(/^[0-9]{1,4}$/, { error: 'Anota solo las últimas 4 cifras de la cuenta pagadora.' }).optional(),
});

export const listarLotesSchema = z
  .strictObject({
    ...paginaSchema.shape,
    estado: z.enum(ESTADOS_DE_LOTE_DE_PAGO).optional(),
    /** Día del lote, desde y hasta (incluidos). */
    desde: dia.optional(),
    hasta: dia.optional(),
  })
  .refine((v) => v.desde === undefined || v.hasta === undefined || v.desde <= v.hasta, { error: 'La fecha «desde» no puede ser posterior a «hasta».' });

export const sacarPagoDelLoteSchema = z.strictObject({ loteId: z.uuid(), pagoId: z.uuid(), motivo });
export const anularLoteSchema = z.strictObject({ id: z.uuid(), motivo });

// --- Exportación ---

export const filaDeExportacionSchema = z.strictObject({
  pagoId: z.string(),
  codigoDePago: z.string(),
  proveedor: z.string(),
  banco: z.enum(BANCOS_DE_PAGO),
  nombreDeBanco: z.string(),
  tipoNumero: z.enum(['cuenta', 'cci', 'celular']),
  /** El número completo: solo lo recibe quien exporta, y queda registrado. */
  numero: z.string(),
  titular: z.string(),
  montoCentimos: z.number().int(),
  moneda: z.enum(MONEDAS_DE_PAGO),
  concepto: z.string(),
});
export type FilaDeExportacion = z.infer<typeof filaDeExportacionSchema>;

export const exportacionDeLoteSchema = z.strictObject({
  lote: loteDePagoSchema,
  archivo: z.strictObject({
    nombre: z.string(),
    tipoMime: z.literal('text/csv'),
    /** El CSV completo (UTF-8, comas, líneas con CRLF), ordenado por banco, sin marca de orden de bytes. */
    contenido: z.string(),
  }),
  imprimible: z.strictObject({
    generadoEn: z.iso.datetime(),
    generadoPor: z.string(),
    /** Cuántas veces se exportó este lote contando esta. */
    vecesExportado: z.number().int(),
    filas: z.array(filaDeExportacionSchema),
    porBanco: z.array(z.strictObject({ banco: z.enum(BANCOS_DE_PAGO), nombreDeBanco: z.string(), cantidad: z.number().int(), totalCentimos: z.number().int() })),
    totalCentimos: z.number().int(),
  }),
});
export type ExportacionDeLoteDto = z.infer<typeof exportacionDeLoteSchema>;

// --- Marcar pagado o fallido ---

export const marcarPagadoSchema = z
  .strictObject({
    id: z.uuid(),
    /** Día en que se pagó (no puede ser futuro). Sin indicar: hoy. */
    fecha: dia.optional(),
    /** La cuenta de Dinero de la que sale el dinero. Sin indicar: la del lote o, si no tiene, la principal. */
    cuentaId: z.uuid().optional(),
    medioDePago: z.enum(MEDIOS_DE_PAGO).default('transferencia'),
    numeroDeOperacion: numeroDeOperacion.optional(),
    archivo: archivoDeComprobanteSchema.optional(),
  })
  .refine((v) => v.numeroDeOperacion !== undefined || v.archivo !== undefined, faltaPrueba);

export const pagoPagadoSchema = z.strictObject({
  pago: pagoSchema,
  lote: loteDePagoSchema,
  /** La deuda después del abono. */
  deuda: z.strictObject({ id: z.string(), codigo: z.string(), saldoCentimos: z.number().int(), estado: z.enum(['pendiente', 'parcial', 'pagada', 'anulada']) }),
  movimientoId: z.string(),
  comprobanteId: z.string(),
});

export const marcarFallidoSchema = z.strictObject({ id: z.uuid(), motivo });

export const pagoFallidoSchema = z.strictObject({ pago: pagoSchema, lote: loteDePagoSchema });

// --- Resumen e historial ---

export const cantidadYMontoSchema = z.strictObject({ cantidad: z.number().int(), montoCentimos: z.number().int() });
export type CantidadYMonto = z.infer<typeof cantidadYMontoSchema>;

export const resumenDePagosPorMonedaSchema = z.strictObject({
  moneda: z.enum(MONEDAS_DE_PAGO),
  pendientePorAprobar: cantidadYMontoSchema,
  aprobadoSinPagar: cantidadYMontoSchema,
  enLote: cantidadYMontoSchema,
  pagadoHoy: cantidadYMontoSchema,
  pagadoEstaSemana: cantidadYMontoSchema,
  /** Pagos pendientes, aprobados o en lote cuyo vencimiento ya pasó. */
  vencidos: cantidadYMontoSchema,
});

export const resumenDePagosSchema = z.strictObject({
  hoy: z.string(),
  /** La semana va de lunes a hoy. */
  semanaDesde: z.string(),
  gastoDesde: z.string(),
  gastoHasta: z.string(),
  monedas: z.array(resumenDePagosPorMonedaSchema),
  /** Lo pagado entre `gastoDesde` y `gastoHasta`, por la categoría del movimiento del pago (las deudas no llevan categoría). */
  gastoPorCategoria: z.array(z.strictObject({ categoriaId: z.string().nullable(), categoria: z.string(), moneda: z.enum(MONEDAS_DE_PAGO), cantidad: z.number().int(), montoCentimos: z.number().int() })),
});
export type ResumenDePagosDto = z.infer<typeof resumenDePagosSchema>;

export const verResumenDePagosSchema = z
  .strictObject({
    /** Rango de la fecha de pago para el gasto por categoría. Sin indicar: lo que va del mes. */
    desde: dia.optional(),
    hasta: dia.optional(),
  })
  .refine((v) => v.desde === undefined || v.hasta === undefined || v.desde <= v.hasta, { error: 'La fecha «desde» no puede ser posterior a «hasta».' });

export const historialDePagosSchema = z
  .strictObject({
    ...paginaSchema.shape,
    pagoId: z.uuid().optional(),
    loteId: z.uuid().optional(),
    /** Quién hizo el hecho (el identificador de la persona). */
    hechoPor: texto(100).min(1).optional(),
    entidad: z.enum(ENTIDADES_DE_EVENTO_DE_PAGO).optional(),
    accion: z.enum(ACCIONES_DE_PAGO).optional(),
    /** Día del hecho (día de la empresa), desde y hasta (incluidos). */
    desde: dia.optional(),
    hasta: dia.optional(),
  })
  .refine((v) => v.desde === undefined || v.hasta === undefined || v.desde <= v.hasta, { error: 'La fecha «desde» no puede ser posterior a «hasta».' });

export const contratosDeLotesDePago = {
  lote_armar: contrato(armarLoteSchema, loteConPagosSchema),
  lote_exportar: contrato(z.strictObject({ id: z.uuid() }), exportacionDeLoteSchema),
  lote_ver: contrato(z.strictObject({ id: z.uuid() }), loteConHistorialSchema),
  lotes_listar: contrato(listarLotesSchema, listadoSchema(loteDePagoSchema)),
  lote_sacar_pago: contrato(sacarPagoDelLoteSchema, loteConPagosSchema),
  lote_anular: contrato(anularLoteSchema, loteConPagosSchema),
  pago_marcar_pagado: contrato(marcarPagadoSchema, pagoPagadoSchema),
  pago_marcar_fallido: contrato(marcarFallidoSchema, pagoFallidoSchema),
  pago_comprobante_subir: contrato(subirComprobanteSchema, comprobanteDePagoSchema),
  pago_comprobantes_ver: contrato(verComprobantesSchema, z.strictObject({ items: z.array(comprobanteDePagoSchema) })),
  pagos_resumen: contrato(verResumenDePagosSchema, resumenDePagosSchema),
  pagos_historial: contrato(historialDePagosSchema, listadoSchema(eventoDePagoSchema)),
} as const;
