import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { TIPOS_DE_COMPROBANTE } from './fiscal.js';

// Comprobantes de venta y de compra anotados a mano (borrador de declaración del contador). No se emite nada:
// el comprobante ya existe fuera de Capaz. Este archivo NO importa `registro.ts`; `registro.ts` lo incorpora.

export const SENTIDOS_DE_COMPROBANTE = ['venta', 'compra'] as const;
export const ESTADOS_DE_COMPROBANTE = ['vigente', 'anulado'] as const;
/** Por qué se anula: se anotó mal (sale del registro) o el comprobante se dio de baja (queda en cero). */
export const CLASES_DE_ANULACION = ['error', 'baja'] as const;
export const MONEDAS_DE_COMPROBANTE = ['PEN', 'USD', 'EUR'] as const;
/** El comprobante que se anotó a partir de una factura de proveedor del módulo Compras: su `origenId` es el de esa factura. */
export const ORIGEN_FACTURA_DE_PROVEEDOR = 'factura_de_proveedor';
export const ORIGENES_DE_COMPROBANTE = ['pedido', 'movimiento', 'mostrador', ORIGEN_FACTURA_DE_PROVEEDOR] as const;
export const MAXIMO_DE_COMPROBANTES = 2000;

const texto = (max: number) => z.string().trim().max(max);
const dia = z.iso.date().refine((d) => d >= '2000-01-01', { error: 'La fecha no puede ser anterior al año 2000.' });
const centimos = z.number().int().safe().min(0, { error: 'El importe no puede ser negativo.' }).max(1_000_000_000_000, { error: 'El importe es demasiado grande.' });
const serie = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,20}$/, { error: 'La serie lleva letras y números (por ejemplo F001 o B001).' });
/** Sin ceros a la izquierda: F001-125 y F001-00000125 son el mismo comprobante. */
const numero = z.string().trim().regex(/^[0-9]{1,20}$/, { error: 'El número del comprobante lleva solo dígitos.' }).transform((n) => n.replace(/^0+(?=\d)/, ''));
/** Los tipos que dan crédito fiscal piden el proveedor: sin él no se distingue de otro proveedor con la misma serie y número. */
export const TIPOS_DE_COMPRA_CON_PROVEEDOR = ['01', '07', '08', '14'] as const;
const tipo = z.enum(TIPOS_DE_COMPROBANTE, { error: 'Ese tipo de comprobante no existe.' });
/** Mes en que se declara, `AAAA-MM`. */
const periodo = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'El periodo se escribe AAAA-MM, por ejemplo 2026-11.' });

export const comprobanteSchema = z.strictObject({
  id: z.string(),
  sentido: z.enum(SENTIDOS_DE_COMPROBANTE),
  tipo: z.enum(TIPOS_DE_COMPROBANTE),
  serie: z.string(),
  numero: z.string(),
  fechaEmision: dia,
  fechaVencimiento: dia.nullable(),
  /** Mes en que se declara: el que se le asignó o, si no, el de su emisión. */
  periodo,
  contactoId: z.string().nullable(),
  contactoNombre: z.string().nullable(),
  contactoDocumentoTipo: z.string().nullable(),
  contactoDocumentoNumero: z.string().nullable(),
  baseCentimos: z.number().int(),
  igvCentimos: z.number().int(),
  noGravadoCentimos: z.number().int(),
  totalCentimos: z.number().int(),
  moneda: z.enum(MONEDAS_DE_COMPROBANTE),
  tipoCambioMilesimas: z.number().int().nullable(),
  modificaTipo: z.string().nullable(),
  modificaSerie: z.string().nullable(),
  modificaNumero: z.string().nullable(),
  origenTipo: z.string().nullable(),
  origenId: z.string().nullable(),
  /** ¿La compra salió con el RUC de la empresa? Nulo = nadie lo anotó. Decide si una boleta sirve como gasto. */
  conRucDelComprador: z.boolean().nullable(),
  /** El proveedor está marcado como Nuevo RUS en su ficha. */
  contactoEsNuevoRus: z.boolean(),
  /** El primer comprobante de su cadena de correcciones (él mismo si nunca se corrigió): con él se enlazan el almacén, el pago y la deuda. */
  primeroId: z.string(),
  notas: z.string().nullable(),
  estado: z.enum(ESTADOS_DE_COMPROBANTE),
  motivoAnulacion: z.string().nullable(),
  anulacion: z.enum(CLASES_DE_ANULACION).nullable(),
  creadoEn: z.iso.datetime(),
});
export type ComprobanteDto = z.infer<typeof comprobanteSchema>;

/** El total no se envía: es base + IGV + no gravado. Una nota de crédito o de débito dice a qué comprobante modifica. */
export const registrarComprobanteSchema = z
  .strictObject({
    sentido: z.enum(SENTIDOS_DE_COMPROBANTE),
    tipo,
    serie,
    numero,
    fechaEmision: dia,
    fechaVencimiento: dia.optional(),
    /** Solo si se declara en un mes distinto al de la emisión (una compra anotada tarde). Nunca antes de la emisión. */
    periodo: periodo.optional(),
    contactoId: z.uuid().optional(),
    baseCentimos: centimos,
    igvCentimos: centimos,
    noGravadoCentimos: centimos.default(0),
    moneda: z.enum(MONEDAS_DE_COMPROBANTE).default('PEN'),
    tipoCambioMilesimas: z.number().int().safe().min(1).max(100_000).optional(),
    modificaTipo: tipo.optional(),
    modificaSerie: serie.optional(),
    modificaNumero: numero.optional(),
    origenTipo: z.enum(ORIGENES_DE_COMPROBANTE).optional(),
    origenId: texto(100).min(1).optional(),
    /** Solo en compras: si el comprobante salió con el RUC de la empresa. Sin él queda «sin dato». */
    conRucDelComprador: z.boolean().optional(),
    notas: texto(500).optional(),
  })
  .superRefine((v, ctx) => {
    const aviso = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    const esNota = v.tipo === '07' || v.tipo === '08';
    if (esNota && !(v.modificaTipo && v.modificaSerie && v.modificaNumero)) aviso('modificaNumero', 'Una nota de crédito o de débito dice qué comprobante modifica: tipo, serie y número.');
    if (!esNota && (v.modificaTipo || v.modificaSerie || v.modificaNumero)) aviso('modificaTipo', 'Solo las notas de crédito y de débito modifican otro comprobante.');
    if (v.moneda === 'PEN' && v.tipoCambioMilesimas !== undefined) aviso('tipoCambioMilesimas', 'El tipo de cambio solo se anota si el comprobante no está en soles.');
    if (v.sentido === 'compra' && !v.contactoId && (TIPOS_DE_COMPRA_CON_PROVEEDOR as readonly string[]).includes(v.tipo)) aviso('contactoId', 'Una compra con factura o nota lleva el proveedor.');
    if (v.sentido === 'venta' && v.conRucDelComprador !== undefined) aviso('conRucDelComprador', 'Si salió con tu RUC solo se anota en las compras.');
    if (v.fechaVencimiento && v.fechaVencimiento < v.fechaEmision) aviso('fechaVencimiento', 'El vencimiento no puede ser anterior a la emisión.');
    if (v.periodo !== undefined && v.periodo < v.fechaEmision.slice(0, 7)) aviso('periodo', 'No se puede declarar en un mes anterior al de la emisión.');
    if ((v.origenTipo === undefined) !== (v.origenId === undefined)) aviso('origenId', 'Indica de dónde viene el comprobante: tipo e identificador, o ninguno.');
    if (v.origenTipo === ORIGEN_FACTURA_DE_PROVEEDOR) {
      if (v.sentido !== 'compra') aviso('origenTipo', 'Solo una compra puede venir de una factura de proveedor.');
      if (v.origenId !== undefined && !z.uuid().safeParse(v.origenId).success) aviso('origenId', 'La factura de proveedor se identifica con su código.');
    }
  });
export type RegistrarComprobante = z.infer<typeof registrarComprobanteSchema>;

export const listarComprobantesSchema = z.strictObject({
  desde: dia.optional(),
  hasta: dia.optional(),
  sentido: z.enum(SENTIDOS_DE_COMPROBANTE).optional(),
  origenTipo: z.enum(ORIGENES_DE_COMPROBANTE).optional(),
  origenId: texto(100).min(1).optional(),
  incluirAnulados: z.boolean().default(false),
});
export const comprobantesListadosSchema = z.strictObject({ items: z.array(comprobanteSchema).max(MAXIMO_DE_COMPROBANTES), total: z.number().int() });
export type ComprobantesListadosDto = z.infer<typeof comprobantesListadosSchema>;

export const contratosDeRegistroComprobantes = {
  comprobante_registrar: contrato(registrarComprobanteSchema, comprobanteSchema),
  comprobante_corregir: contrato(z.strictObject({ id: z.uuid(), comprobante: registrarComprobanteSchema }), comprobanteSchema),
  comprobante_anular: contrato(z.strictObject({ id: z.uuid(), motivo: texto(300).min(1, { error: 'Indica el motivo.' }), clase: z.enum(CLASES_DE_ANULACION).default('error') }), comprobanteSchema),
  comprobantes_listar: contrato(listarComprobantesSchema, comprobantesListadosSchema),
} as const;
