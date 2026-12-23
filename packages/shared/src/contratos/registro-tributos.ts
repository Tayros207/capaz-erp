import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { REGIMENES } from './fiscal.js';

// Lecturas tributarias calculadas en el servidor: ESTIMACIONES para conversar con el contador. Ninguna declara ni paga nada.
// Este archivo NO importa `registro.ts`; `registro.ts` lo incorpora.

const entero = z.number().int();
const anio = entero.min(2000).max(2100);

/** Qué pasó con las facturas y boletas del módulo Compras al armar la cuenta. Sin ellas el dato puede quedarse corto. */
export const LECTURAS_DE_COMPRAS = ['incluidas', 'sin_modulo', 'sin_acceso'] as const;
export type LecturaDeCompras = (typeof LECTURAS_DE_COMPRAS)[number];

export const boletasDeCompraResumenSchema = z.strictObject({
  anio,
  /** Siempre `true`: es una estimación, no una cifra oficial. */
  estimado: z.literal(true),
  regimen: z.enum(REGIMENES),
  /** `false`: nadie guardó la política fiscal y el régimen es el de partida. */
  regimenConfirmado: z.boolean(),
  /** En el RER y en el Nuevo RUS el gasto no cambia la renta: el tope es solo informativo. */
  elGastoCambiaLaRenta: z.boolean(),
  compras: z.enum(LECTURAS_DE_COMPRAS),
  cantidad: entero,
  totalCentimos: entero,
  sustentan: z.strictObject({ cantidad: entero, totalCentimos: entero }),
  noSustentan: z.array(z.strictObject({ motivo: z.enum(['da_credito', 'nuevo_rus_con_ruc', 'sin_ruc', 'ruc_sin_dato', 'no_es_nuevo_rus', 'sin_codigo']), cantidad: entero, totalCentimos: entero })),
  baseDelTopeCentimos: entero,
  topeCentimos: entero,
  topePorUit: z.boolean(),
  quedaCentimos: entero,
  excesoCentimos: entero,
  usadoPorcentaje: entero.nullable(),
  uitAnio: entero,
  uitDelAnio: z.boolean(),
  avisos: z.array(z.string()),
});
export type BoletasDeCompraResumenDto = z.infer<typeof boletasDeCompraResumenSchema>;

/**
 * `estimado`: hay cifra. `incompleto`: faltan ventas por anotar y no se da ninguna. `no_calcula`: el Nuevo RUS paga una cuota fija.
 */
export const ESTADOS_DE_LA_ESTIMACION = ['estimado', 'incompleto', 'no_calcula'] as const;

export const cifraDeTributosSchema = z.strictObject({
  igvDeVentasCentimos: entero,
  igvDeComprasCentimos: entero,
  saldoAFavorAnteriorCentimos: entero,
  igvPorPagarCentimos: entero,
  saldoAFavorSiguienteCentimos: entero,
  ingresosNetosCentimos: entero,
  tasaDeRentaMilesimas: entero.nullable(),
  pagoACuentaCentimos: entero,
  totalAPagarCentimos: entero,
});

export const tributosEstimadosSchema = z.strictObject({
  /** El mes que se declara, `AAAA-MM`. */
  mes: z.string(),
  estimado: z.literal(true),
  /** Lo que va siempre junto a la cifra. */
  sello: z.string(),
  estado: z.enum(ESTADOS_DE_LA_ESTIMACION),
  /** El mes todavía no termina: es lo que va hasta hoy. */
  enCurso: z.boolean(),
  regimen: z.enum(REGIMENES),
  regimenConfirmado: z.boolean(),
  /** `null` si está incompleto o el régimen no la calcula: no hay que deducirla de otros datos. */
  cifra: cifraDeTributosSchema.nullable(),
  completitud: z.strictObject({
    completo: z.boolean(),
    ventasAnotadas: entero,
    comprasAnotadas: entero,
    /** `null`: no se pudieron ver los pedidos. */
    pedidosSinComprobante: entero.nullable(),
    sinComprobanteCentimos: entero,
    falta: z.array(z.string()),
  }),
  compras: z.enum(LECTURAS_DE_COMPRAS),
  /** Hasta cuándo se declara y se presentan los registros; `null` si no se sabe, y `sinVencimiento` dice por qué. */
  vencimiento: z.strictObject({ declaracion: z.string(), registros: z.string() }).nullable(),
  sinVencimiento: z.string().nullable(),
  alertas: z.array(z.strictObject({ nivel: z.enum(['bloqueante', 'aviso']), texto: z.string(), detalle: z.array(z.string()) })),
  avisos: z.array(z.string()),
});
export type TributosEstimadosDto = z.infer<typeof tributosEstimadosSchema>;

const topeSchema = z.strictObject({ topeCentimos: entero, usadoPorcentaje: entero, quedaCentimos: entero });

export const tributosAcumuladosSchema = z.strictObject({
  anio,
  estimado: z.literal(true),
  sello: z.string(),
  regimen: z.enum(REGIMENES),
  regimenConfirmado: z.boolean(),
  ingresosCentimos: entero,
  comprasCentimos: entero,
  /** `true`: hay meses sin ventas anotadas, así que lo sumado es un mínimo. */
  esMinimo: z.boolean(),
  mesesSinVentas: z.array(z.string()),
  /** `null`: el régimen no tiene ese tope. */
  topeDeIngresos: topeSchema.nullable(),
  topeDeCompras: topeSchema.nullable(),
  /** Solo en el MYPE Tributario: pasadas las 300 UIT la renta deja de ser 1 %. */
  tope300Uit: topeSchema.nullable(),
  meses: z.array(z.strictObject({ mes: z.string(), ventasAnotadas: entero, ingresosCentimos: entero, comprasCentimos: entero })),
  avisos: z.array(z.string()),
});
export type TributosAcumuladosDto = z.infer<typeof tributosAcumuladosSchema>;

export const mesDeclarado = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, { error: 'El mes va como AAAA-MM.' });
/** El saldo a favor de IGV de la declaración anterior; Capaz no lo conoce. */
export const saldoAFavor = entero.min(0).max(1_000_000_000_000).default(0);
export const estimarTributosSchema = z.strictObject({ mes: mesDeclarado.optional(), saldoAFavorCentimos: saldoAFavor });

export const contratosDeRegistroTributos = {
  tributos_estimar: contrato(estimarTributosSchema, tributosEstimadosSchema),
  tributos_acumulado: contrato(z.strictObject({ anio: anio.optional() }), tributosAcumuladosSchema),
  boletas_de_compra_resumen: contrato(z.strictObject({ anio: anio.optional() }), boletasDeCompraResumenSchema),
} as const;
