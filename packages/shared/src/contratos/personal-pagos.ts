import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { listadoSchema, paginaSchema } from '../listado.js';
import { adelantoSchema, MEDIOS_DE_PAGO_AL_PERSONAL } from './personal.js';

// Personal · pagos al personal (0055). Cuenta interna de lo que el negocio le paga a su gente; no es planilla ni boleta.
// Lo pagado es, en la práctica, el sueldo: no viaja con nombre en eventos ni con montos en auditoría.

export const PERIODOS_DE_PAGO = ['semanal', 'quincenal', 'mensual'] as const;
export type PeriodoDePago = (typeof PERIODOS_DE_PAGO)[number];
export const NOMBRE_DE_PERIODO_DE_PAGO: Readonly<Record<PeriodoDePago, string>> = { semanal: 'cada semana', quincenal: 'cada quincena', mensual: 'cada mes' };

export const ESTADOS_DE_PAGO_AL_PERSONAL = ['pendiente', 'pagado', 'anulado'] as const;
export type EstadoDePagoAlPersonal = (typeof ESTADOS_DE_PAGO_AL_PERSONAL)[number];
/** `periodo`: el pago de una semana, quincena o mes. `suelto`: un pago aparte (un bono, lo último de quien se va), con su motivo. */
export const TIPOS_DE_PAGO_AL_PERSONAL = ['periodo', 'suelto'] as const;
export type TipoDePagoAlPersonal = (typeof TIPOS_DE_PAGO_AL_PERSONAL)[number];
export const FILTROS_DE_PAGOS_AL_PERSONAL = ['pagados', 'por_pagar', 'anulados', 'todos'] as const;

export const CLASES_DE_EXTRA = ['bono', 'horas_extra', 'movilidad', 'otro_extra'] as const;
export const CLASES_DE_DESCUENTO = ['adelanto', 'falta', 'tardanza', 'dano', 'retencion', 'otro_descuento'] as const;
export const CLASES_DE_CONCEPTO = [...CLASES_DE_EXTRA, ...CLASES_DE_DESCUENTO] as const;
export type ClaseDeConcepto = (typeof CLASES_DE_CONCEPTO)[number];
export type TipoDeConcepto = 'extra' | 'descuento';
export const NOMBRE_DE_CLASE_DE_CONCEPTO: Readonly<Record<ClaseDeConcepto, string>> = {
  bono: 'Bono',
  horas_extra: 'Horas extra',
  movilidad: 'Movilidad',
  otro_extra: 'Otro extra',
  adelanto: 'Adelanto',
  falta: 'Falta',
  tardanza: 'Tardanza',
  dano: 'Daño o pérdida',
  retencion: 'Retención indicada por el contador',
  otro_descuento: 'Otro descuento',
};
export const tipoDeClase = (clase: ClaseDeConcepto): TipoDeConcepto => ((CLASES_DE_EXTRA as readonly string[]).includes(clase) ? 'extra' : 'descuento');

const texto = (max: number) => z.string().trim().max(max);
const id = z.uuid();
const soloId = z.strictObject({ id });
const dia = z.iso.date();
const centimos = z.number().int().safe();
const medio = z.enum(MEDIOS_DE_PAGO_AL_PERSONAL);

// --- Acuerdo de pago ---

export const acuerdoDePagoSchema = z.strictObject({
  id: z.string(),
  colaboradorId: z.string(),
  periodo: z.enum(PERIODOS_DE_PAGO),
  montoCentimos: z.number().int(),
  medioHabitual: medio,
  /** Lo que el negocio descuenta por cada falta, si lo fijó. Solo sirve para sugerir el descuento: nunca se aplica solo. */
  porFaltaCentimos: z.number().int().nullable(),
  vigenteDesde: z.iso.date(),
  vigente: z.boolean(),
  creadoEn: z.iso.datetime(),
});
export type AcuerdoDePagoDto = z.infer<typeof acuerdoDePagoSchema>;

export const fijarAcuerdoDePagoSchema = z.strictObject({
  colaboradorId: id,
  periodo: z.enum(PERIODOS_DE_PAGO),
  montoCentimos: centimos.min(1, { error: 'El monto debe ser mayor que cero.' }),
  medioHabitual: medio.default('efectivo'),
  porFaltaCentimos: centimos.min(1, { error: 'El descuento por falta debe ser mayor que cero (o déjalo vacío).' }).nullish(),
});

// --- Pago ---

export const conceptoDePagoSchema = z.strictObject({
  tipo: z.enum(['extra', 'descuento']),
  clase: z.enum(CLASES_DE_CONCEPTO),
  montoCentimos: z.number().int(),
  descripcion: z.string().nullable(),
  adelantoId: z.string().nullable(),
  adelantoCodigo: z.string().nullable(),
  /** Lo que queda por descontar de ese adelanto hoy (con este pago ya contado, si no está anulado). */
  adelantoSaldoCentimos: z.number().int().nullable(),
});
export type ConceptoDePagoDto = z.infer<typeof conceptoDePagoSchema>;

export const pagoAlPersonalSchema = z.strictObject({
  id: z.string(),
  /** `PP-2026-0001`; nulo mientras no se paga. */
  codigo: z.string().nullable(),
  colaboradorId: z.string(),
  colaboradorNombre: z.string(),
  colaboradorDocumento: z.string().nullable(),
  periodoDesde: z.iso.date(),
  periodoHasta: z.iso.date(),
  baseCentimos: z.number().int(),
  extrasCentimos: z.number().int(),
  descuentosCentimos: z.number().int(),
  aPagarCentimos: z.number().int(),
  estado: z.enum(ESTADOS_DE_PAGO_AL_PERSONAL),
  pagadoEl: z.iso.date().nullable(),
  medioDePago: medio.nullable(),
  numeroDeOperacion: z.string().nullable(),
  pagadoPor: z.string().nullable(),
  pagadoEn: z.iso.datetime().nullable(),
  nota: z.string().nullable(),
  tipo: z.enum(TIPOS_DE_PAGO_AL_PERSONAL),
  /** Tiene pegada la foto o el PDF de su comprobante (se pide aparte: pesa). */
  tieneComprobante: z.boolean(),
  reemplazaA: z.string().nullable(),
  anuladoEn: z.iso.datetime().nullable(),
  anuladoPor: z.string().nullable(),
  motivoAnulacion: z.string().nullable(),
  creadoPor: z.string(),
  creadoEn: z.iso.datetime(),
  conceptos: z.array(conceptoDePagoSchema),
});
export type PagoAlPersonalDto = z.infer<typeof pagoAlPersonalSchema>;

const conceptoDeEntradaSchema = z
  .strictObject({
    clase: z.enum(CLASES_DE_CONCEPTO),
    montoCentimos: centimos.min(1, { error: 'El monto debe ser mayor que cero.' }),
    descripcion: texto(200).nullish(),
    adelantoId: id.optional(),
  })
  .refine((c) => (c.clase === 'adelanto') === (c.adelantoId !== undefined), { error: 'Un descuento de adelanto indica su adelanto, y solo él.', path: ['adelantoId'] });
export type ConceptoDeEntrada = z.infer<typeof conceptoDeEntradaSchema>;

export const prepararPagoSchema = z
  .strictObject({
    colaboradorId: id,
    desde: dia,
    hasta: dia,
    baseCentimos: centimos.min(0, { error: 'El monto no puede ser negativo.' }),
    conceptos: z.array(conceptoDeEntradaSchema).max(40).default([]),
    nota: texto(300).nullish(),
    /** El pago que este corrige: uno por pagar (se descarta) o uno anulado (queda enlazado). */
    reemplazaA: id.optional(),
    /** Un pago suelto no es de un período: lleva un solo día y su motivo en `nota`; no choca con los pagos de período. */
    tipo: z.enum(TIPOS_DE_PAGO_AL_PERSONAL).default('periodo'),
  })
  .refine((v) => v.desde <= v.hasta, { error: 'El período empieza antes de terminar.', path: ['hasta'] })
  .refine((v) => v.tipo === 'periodo' || v.desde === v.hasta, { error: 'Un pago suelto lleva un solo día.', path: ['hasta'] })
  .refine((v) => v.tipo === 'periodo' || (v.nota ?? '').trim().length > 0, { error: 'Di por qué es este pago suelto.', path: ['nota'] });

export const pagarPagoSchema = z.strictObject({
  id,
  fecha: dia.optional(),
  medioDePago: medio.default('efectivo'),
  numeroDeOperacion: texto(60).nullish(),
});

export const listarPagosAlPersonalSchema = z
  .strictObject({
    ...paginaSchema.shape,
    estado: z.enum(FILTROS_DE_PAGOS_AL_PERSONAL).default('pagados'),
    colaboradorId: id.optional(),
    /** Por el último día del período. */
    desde: dia.optional(),
    hasta: dia.optional(),
  })
  .refine((v) => v.desde === undefined || v.hasta === undefined || v.desde <= v.hasta, { error: 'El período empieza antes de terminar.' });

// --- La pantalla de pagar ---

export const descuentoPropuestoSchema = z.strictObject({
  adelantoId: z.string(),
  codigo: z.string(),
  fecha: z.iso.date(),
  saldoCentimos: z.number().int(),
  cuotaCentimos: z.number().int().nullable(),
  /** Lo que se propone descontar en este pago (0 si ya no entra sin dejar el pago en negativo, o si está en pausa). */
  montoCentimos: z.number().int(),
  pausado: z.boolean(),
});
export type DescuentoPropuestoDto = z.infer<typeof descuentoPropuestoSchema>;

export const SITUACIONES_DE_FILA_DE_PAGO = ['sin_acuerdo', 'por_pagar', 'atrasado', 'pagado'] as const;
export type SituacionDeFilaDePago = (typeof SITUACIONES_DE_FILA_DE_PAGO)[number];

export const filaDePagoSchema = z.strictObject({
  colaboradorId: z.string(),
  colaboradorNombre: z.string(),
  cargo: z.string().nullable(),
  acuerdo: acuerdoDePagoSchema.nullable(),
  periodo: z.strictObject({ desde: z.iso.date(), hasta: z.iso.date() }).nullable(),
  situacion: z.enum(SITUACIONES_DE_FILA_DE_PAGO),
  /** El pago guardado de ese período (por pagar o pagado), si lo hay. */
  pago: pagoAlPersonalSchema.nullable(),
  /** Sin pago guardado: lo que el sistema propone. */
  propuesta: z.strictObject({ baseCentimos: z.number().int(), descuentos: z.array(descuentoPropuestoSchema), aPagarCentimos: z.number().int() }).nullable(),
  /** Adelantos de la persona que aún tienen saldo y se pueden descontar (para agregarlos o cambiarlos a mano). */
  adelantos: z.array(descuentoPropuestoSchema),
  asistencia: z.strictObject({ presentes: z.number().int(), tardanzas: z.number().int(), faltas: z.number().int(), permisos: z.number().int(), descansos: z.number().int() }).nullable(),
  /** Si el acuerdo dice cuánto se descuenta por falta y hubo faltas en el período: lo que se sugiere descontar. Nunca viene ya aplicado. */
  faltaSugerida: z.strictObject({ faltas: z.number().int(), montoCentimos: z.number().int() }).nullable(),
  /**
   * Sin pago guardado: el período que toca no es uno entero (se cambió cada cuánto se le paga, o un pago cortó el período).
   * La propuesta trae el monto del acuerdo solo como referencia: hay que escribir cuánto le toca; no se prorratea ni se paga en bloque.
   */
  periodoRecortado: z.boolean(),
});
export type FilaDePagoDto = z.infer<typeof filaDePagoSchema>;

export const pagosDelPeriodoSchema = z.strictObject({
  hoy: z.iso.date(),
  /** Adelantos anteriores a Pagos que nadie ha confirmado todavía: mientras haya, no se descuentan. */
  adelantosAnteriores: z.number().int(),
  porPagar: z.strictObject({ personas: z.number().int(), totalCentimos: z.number().int() }),
  filas: z.array(filaDePagoSchema),
  /** Pagos sueltos preparados que aún no se pagan. */
  sueltosPorPagar: z.array(pagoAlPersonalSchema),
});
export type PagosDelPeriodoDto = z.infer<typeof pagosDelPeriodoSchema>;

// --- Adelantos: saldar y el paso «Adelantos anteriores» ---

export const saldarAdelantosSchema = z.strictObject({
  ids: z.array(id).min(1, { error: 'Indica al menos un adelanto.' }).max(200),
  motivo: texto(300).min(1, { error: 'Indica el motivo.' }),
});
export const adelantosSaldadosSchema = z.strictObject({ saldados: z.number().int(), totalCentimos: z.number().int() });

export const confirmarAdelantosAnterioresSchema = z.strictObject({
  /** Los que todavía se deben: quedan por descontar. Todos los demás se dan por descontados. */
  seDeben: z.array(id).max(500).default([]),
});
export const adelantosAnterioresSchema = z.strictObject({ items: z.array(adelantoSchema), totalCentimos: z.number().int() });
export const adelantosAnterioresConfirmadosSchema = z.strictObject({
  dadosPorDescontados: z.number().int(),
  quedanPorDescontar: z.number().int(),
  porDescontarCentimos: z.number().int(),
});

export const contratosDePersonalPagos = {
  acuerdo_pago_fijar: contrato(fijarAcuerdoDePagoSchema, acuerdoDePagoSchema),
  acuerdo_pago_ver: contrato(z.strictObject({ colaboradorId: id }), z.strictObject({ vigente: acuerdoDePagoSchema.nullable(), anteriores: z.array(acuerdoDePagoSchema) })),
  pagos_personal_periodo: contrato(z.strictObject({ fecha: dia.optional() }), pagosDelPeriodoSchema),
  pago_personal_preparar: contrato(prepararPagoSchema, pagoAlPersonalSchema),
  pago_personal_pagar: contrato(pagarPagoSchema, pagoAlPersonalSchema),
  pago_personal_descartar: contrato(soloId, pagoAlPersonalSchema),
  pago_personal_anular: contrato(z.strictObject({ id, motivo: texto(300).min(1, { error: 'Indica el motivo.' }) }), pagoAlPersonalSchema),
  pago_personal_ver: contrato(soloId, pagoAlPersonalSchema),
  pagos_personal_listar: contrato(listarPagosAlPersonalSchema, listadoSchema(pagoAlPersonalSchema)),
  adelantos_saldar: contrato(saldarAdelantosSchema, adelantosSaldadosSchema),
  adelantos_anteriores_ver: contrato(z.strictObject({}), adelantosAnterioresSchema),
  adelantos_anteriores_confirmar: contrato(confirmarAdelantosAnterioresSchema, adelantosAnterioresConfirmadosSchema),
} as const;

// Sin persona: solo el pago, su código, el monto que salió, el día y el medio. Dinero no necesita saber a quién.
export const eventosDePersonalPagos = {
  'pago_personal.pagado': z.strictObject({ pagoId: z.string(), codigo: z.string(), montoCentimos: z.number().int(), fecha: z.iso.date(), medioDePago: medio }),
  'pago_personal.anulado': z.strictObject({ pagoId: z.string(), codigo: z.string() }),
} as const;
