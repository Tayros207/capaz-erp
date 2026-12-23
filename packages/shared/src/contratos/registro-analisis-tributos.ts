import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { cifraDeTributosSchema, mesDeclarado, saldoAFavor, tributosEstimadosSchema } from './registro-tributos.js';

// El análisis de los tributos de un mes: lo estimado, los escenarios, la historia y sus lecturas. Solo lee: nada se declara ni se guarda.
// Lo anotado (declarable) y lo proyectado van siempre en campos distintos y con su rótulo.

const entero = z.number().int();

/** `anotado`: solo comprobantes. `facturando_todo`: más los pedidos del mes sin comprobante. `proyeccion`: además, lo que falta del mes. */
export const ESCENARIOS = ['anotado', 'facturando_todo', 'proyeccion'] as const;
export type ClaveDeEscenario = (typeof ESCENARIOS)[number];
export const ROTULOS = ['Estimado', 'Proyección'] as const;
export const CONFIANZAS = ['alta', 'media', 'baja'] as const;
export type Confianza = (typeof CONFIANZAS)[number];

export const escenarioSchema = z.strictObject({
  clave: z.enum(ESCENARIOS),
  nombre: z.string(),
  rotulo: z.enum(ROTULOS),
  /** `null`: no se puede dar, y `motivo` dice por qué. No hay que deducirla de otros datos. */
  cifra: cifraDeTributosSchema.nullable(),
  motivo: z.string().nullable(),
  /** De qué sale la cifra, en palabras. */
  base: z.array(z.string()),
  /** Solo en las proyecciones. */
  confianza: z.strictObject({ nivel: z.enum(CONFIANZAS), porQue: z.string() }).nullable(),
  avisos: z.array(z.string()),
});
export type EscenarioDto = z.infer<typeof escenarioSchema>;

const impuestosSchema = z.strictObject({ igvCentimos: entero, rentaCentimos: entero });

export const mesDelAnalisisSchema = z.strictObject({
  mes: z.string(),
  /** Sin IGV, con las notas de crédito restando. */
  ventasCentimos: entero,
  comprasCentimos: entero,
  /** Pedidos sin comprobante, sin IGV; `null` si no se pueden ver los pedidos. */
  sinComprobanteCentimos: entero.nullable(),
  /** IGV y renta con lo anotado; `null` si ese mes está incompleto. */
  anotado: impuestosSchema.nullable(),
  /** IGV y renta si se facturaran también sus pedidos: es una proyección, no se mezcla con lo anotado. */
  facturandoTodo: impuestosSchema.nullable(),
});
export type MesDelAnalisis = z.infer<typeof mesDelAnalisisSchema>;

export const diaDelAnalisisSchema = z.strictObject({
  dia: entero.min(1).max(31),
  /** Lo vendido hasta ese día, sin IGV (con y sin comprobante); `null` en los días que faltan. */
  vendidoCentimos: entero.nullable(),
  /** Desde hoy hasta el cierre; `null` antes de hoy o si no se puede proyectar. */
  proyectadoCentimos: entero.nullable(),
});
export type DiaDelAnalisis = z.infer<typeof diaDelAnalisisSchema>;

export const DESTINOS_DE_LECTURA = ['ventas', 'compras', 'politica', 'empresa'] as const;
export const lecturaDelMesSchema = z.strictObject({
  clave: z.string(),
  tono: z.enum(['info', 'aviso', 'exito']),
  titulo: z.string(),
  texto: z.string(),
  /** Dónde se resuelve, si hay algo que hacer. */
  destino: z.enum(DESTINOS_DE_LECTURA).nullable(),
});
export type LecturaDelMes = z.infer<typeof lecturaDelMesSchema>;

export const tributosAnalizadosSchema = z.strictObject({
  mes: z.string(),
  hoy: z.string(),
  /** Lo mismo que responde `tributos_estimar`. */
  estimacion: tributosEstimadosSchema,
  escenarios: z.array(escenarioSchema),
  /** El que responde «cuánto me toca pagar»: lo anotado si está completo; si no, una proyección rotulada. `null` si no hay ninguno. */
  principal: z.enum(ESCENARIOS).nullable(),
  /** Días hasta el vencimiento (negativo si ya pasó); `null` si no se sabe la fecha. */
  diasParaVencer: entero.nullable(),
  /** Qué parte de lo vendido en el mes ya tiene comprobante; `null` si no se sabe. */
  ventasConComprobantePorcentaje: entero.min(0).max(100).nullable(),
  /** Lo que habría quedado a favor el mes anterior con lo anotado; `null` si ese mes está incompleto o no quedó nada. */
  saldoAFavorDelMesAnteriorCentimos: entero.nullable(),
  /** El mes anterior, si todavía está a tiempo de declararse y no es el que se está viendo. */
  porDeclarar: z.strictObject({ mes: z.string(), vence: z.string() }).nullable(),
  /** Hasta doce, desde el primero con datos. */
  meses: z.array(mesDelAnalisisSchema),
  /** Lo vendido día por día; vacío si no se pidió con `conDias`. */
  dias: z.array(diaDelAnalisisSchema),
  lecturas: z.array(lecturaDelMesSchema),
});
export type TributosAnalizadosDto = z.infer<typeof tributosAnalizadosSchema>;

export const PARTIDAS = [...ESCENARIOS, 'cero'] as const;
export type PartidaDeSimulacion = (typeof PARTIDAS)[number];

export const tributosSimuladosSchema = z.strictObject({
  mes: z.string(),
  sello: z.string(),
  partida: z.enum(PARTIDAS),
  /** Lo que se simuló, con IGV incluido. */
  ventaCentimos: entero,
  compraCentimos: entero,
  tasaIgvMilesimas: entero,
  /** `null`, los tres, si la partida no tiene cifra: `motivo` dice por qué. */
  antes: cifraDeTributosSchema.nullable(),
  conFactura: cifraDeTributosSchema.nullable(),
  conBoleta: cifraDeTributosSchema.nullable(),
  motivo: z.string().nullable(),
  avisos: z.array(z.string()),
});
export type TributosSimuladosDto = z.infer<typeof tributosSimuladosSchema>;

const montoSimulado = entero.min(0).max(1_000_000_000_000).default(0);

export const contratosDeAnalisisDeTributos = {
  tributos_analizar: contrato(z.strictObject({ mes: mesDeclarado.optional(), saldoAFavorCentimos: saldoAFavor, conDias: z.boolean().default(false) }), tributosAnalizadosSchema),
  tributos_simular: contrato(
    z.strictObject({ mes: mesDeclarado.optional(), saldoAFavorCentimos: saldoAFavor, partida: z.enum(PARTIDAS).default('facturando_todo'), ventaCentimos: montoSimulado, compraCentimos: montoSimulado }),
    tributosSimuladosSchema,
  ),
} as const;
