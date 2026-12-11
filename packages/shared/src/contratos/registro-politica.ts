import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { REGIMENES, TIPOS_DE_COMPROBANTE, type Regimen, type TipoDeComprobante } from './fiscal.js';

// La política fiscal de cada empresa: lo que cambia de una empresa a otra y no debe estar fijo en el código ni en el
// navegador de quien la use. Régimen, tasas, plazo para usar el crédito fiscal y cómo se reconoce cada serie.
// Este archivo NO importa `registro.ts`; `registro.ts` lo incorpora.

/** Hasta cuántos meses después de emitida se puede declarar una compra (el tope de SUNAT para el crédito fiscal). */
export const MAXIMO_DE_MESES_PARA_CREDITO = 12;
export const MAXIMO_DE_REGLAS_DE_SERIE = 30;
/** 18 % en milésimas de punto porcentual (1 % = 1000), igual que el pago a cuenta de renta. */
export const TASA_IGV_POR_DEFECTO_EN_MILESIMAS = 18_000;

/**
 * «Las series que empiezan con ESTO son de ESTE tipo». Con ellas Capaz sugiere el tipo al escribir `EB01-5` o `NVP1-3`.
 * La política de la empresa agrega o cambia reglas; las de abajo son las costumbres del mercado y valen para todas.
 */
export type ReglaDeSerie = { prefijo: string; tipo: TipoDeComprobante };
export const REGLAS_DE_SERIE_BASE: readonly ReglaDeSerie[] = [
  { prefijo: 'EB', tipo: '03' },
  { prefijo: 'B', tipo: '03' },
  { prefijo: 'NV', tipo: '00' },
  { prefijo: 'F', tipo: '01' },
  { prefijo: 'E', tipo: '01' },
];

export const reglaDeSerieSchema = z.strictObject({
  prefijo: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,10}$/, { error: 'El prefijo lleva de 1 a 10 letras o números.' }),
  tipo: z.enum(TIPOS_DE_COMPROBANTE, { error: 'Ese tipo de comprobante no existe.' }),
});

const milesimas = z.number().int().safe().min(0, { error: 'La tasa no puede ser negativa.' }).max(30_000, { error: 'La tasa no puede pasar de 30 %.' });

export const politicaFiscalSchema = z.strictObject({
  regimen: z.enum(REGIMENES),
  /** Pago a cuenta de renta de esta empresa; nulo = el que corresponde al régimen. */
  tasaDeRentaMilesimas: milesimas.nullable(),
  tasaIgvMilesimas: milesimas,
  /** Cuántos meses después de la emisión se puede declarar un comprobante. */
  mesesParaUsarCredito: z.number().int().min(1).max(MAXIMO_DE_MESES_PARA_CREDITO),
  reglasDeSerie: z.array(reglaDeSerieSchema).max(MAXIMO_DE_REGLAS_DE_SERIE, { error: `Hasta ${MAXIMO_DE_REGLAS_DE_SERIE} reglas.` }),
});
export type PoliticaFiscal = z.infer<typeof politicaFiscalSchema>;

/** Lo que dice la política y si la empresa ya la guardó alguna vez (si no, son los valores de partida). */
export const politicaFiscalVistaSchema = politicaFiscalSchema.extend({ personalizada: z.boolean() });
export type PoliticaFiscalDto = z.infer<typeof politicaFiscalVistaSchema>;

export const POLITICA_FISCAL_POR_DEFECTO: PoliticaFiscal = {
  regimen: 'rmt' satisfies Regimen,
  tasaDeRentaMilesimas: null,
  tasaIgvMilesimas: TASA_IGV_POR_DEFECTO_EN_MILESIMAS,
  mesesParaUsarCredito: MAXIMO_DE_MESES_PARA_CREDITO,
  reglasDeSerie: [],
};

/** El tipo que corresponde a una serie, o `null` si ninguna regla la reconoce. Gana el prefijo más largo; a igual largo, la regla de la empresa. */
export function tipoPorSerie(serie: string, reglasDeLaEmpresa: readonly ReglaDeSerie[] = []): TipoDeComprobante | null {
  const s = serie.trim().toUpperCase();
  let mejor: ReglaDeSerie | null = null;
  for (const r of [...reglasDeLaEmpresa, ...REGLAS_DE_SERIE_BASE]) {
    if (s.startsWith(r.prefijo) && (mejor === null || r.prefijo.length > mejor.prefijo.length)) mejor = r;
  }
  return mejor?.tipo ?? null;
}

/** Mes de declaración de un comprobante: el que se le asignó o, si no, el de su emisión (`AAAA-MM`). */
export const periodoDeComprobante = (c: { fechaEmision: string; periodo?: string | null }): string => c.periodo ?? c.fechaEmision.slice(0, 7);

/** Meses de diferencia entre dos `AAAA-MM` (positivo si `hasta` es posterior). */
export function mesesEntre(desde: string, hasta: string): number {
  const [a1 = 0, m1 = 0] = desde.split('-').map(Number);
  const [a2 = 0, m2 = 0] = hasta.split('-').map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

export const contratosDeRegistroPolitica = {
  politica_fiscal_ver: contrato(z.strictObject({}), politicaFiscalVistaSchema),
  politica_fiscal_guardar: contrato(politicaFiscalSchema, politicaFiscalVistaSchema),
} as const;
