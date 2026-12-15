import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { listadoSchema, paginaSchema } from '../listado.js';

// Pagos a proveedores dentro de Dinero (0051; docs/PLAN-PAGOS-EN-DINERO.md). Un pago es una orden de pago sobre una deuda
// `por_pagar` que ya existe. El sistema prepara y registra: nunca mueve dinero por sí solo ni guarda claves del banco.
// Este archivo lleva las herramientas de las etapas P1 y P2 (cuentas de proveedor, programar, aprobar, rechazar, anular y la
// configuración). Dinero siempre en céntimos enteros; los días (`AAAA-MM-DD`) son el día contable de la empresa.

// --- Constantes ---

export const BANCOS_DE_PAGO = ['bcp', 'interbank', 'bbva', 'scotiabank', 'nacion', 'yape', 'plin', 'otro'] as const;
export type BancoDePago = (typeof BANCOS_DE_PAGO)[number];
export const NOMBRES_DE_BANCO: Record<BancoDePago, string> = {
  bcp: 'BCP',
  interbank: 'Interbank',
  bbva: 'BBVA',
  scotiabank: 'Scotiabank',
  nacion: 'Banco de la Nación',
  yape: 'Yape',
  plin: 'Plin',
  otro: 'Otro',
};

/** `cuenta`: número de cuenta del banco. `cci`: código interbancario (20 cifras). `celular`: Yape o Plin. */
export const TIPOS_DE_NUMERO_DE_CUENTA = ['cuenta', 'cci', 'celular'] as const;
export type TipoDeNumeroDeCuenta = (typeof TIPOS_DE_NUMERO_DE_CUENTA)[number];

/** Las monedas en que se puede pagar. Las deudas de Dinero hoy son solo en soles (ver `MONEDA_DE_LAS_DEUDAS`). */
export const MONEDAS_DE_PAGO = ['PEN', 'USD'] as const;
export type MonedaDePago = (typeof MONEDAS_DE_PAGO)[number];
/** Las deudas de Dinero no llevan moneda: son en soles. Mientras sea así, todo pago se programa en soles. */
export const MONEDA_DE_LAS_DEUDAS: MonedaDePago = 'PEN';

export const ESTADOS_DE_CUENTA_DE_PROVEEDOR = ['pendiente', 'verificada', 'inactiva'] as const;
export type EstadoDeCuentaDeProveedor = (typeof ESTADOS_DE_CUENTA_DE_PROVEEDOR)[number];

/** «Fallido» no es un estado: el pago vuelve a `pendiente` y el evento `fallo` guarda el motivo (D3). */
export const ESTADOS_DE_PAGO_A_PROVEEDOR = ['pendiente', 'aprobado', 'en_lote', 'pagado', 'rechazado', 'anulado'] as const;
export type EstadoDePagoAProveedor = (typeof ESTADOS_DE_PAGO_A_PROVEEDOR)[number];
/** Los que todavía pueden pagarse: cuentan como dinero comprometido de la deuda. */
export const ESTADOS_VIVOS_DE_PAGO = ['pendiente', 'aprobado', 'en_lote'] as const satisfies readonly EstadoDePagoAProveedor[];

export const ESTADOS_DE_LOTE_DE_PAGO = ['armado', 'exportado', 'cerrado', 'anulado'] as const;
export type EstadoDeLoteDePago = (typeof ESTADOS_DE_LOTE_DE_PAGO)[number];

export const ENTIDADES_DE_EVENTO_DE_PAGO = ['pago', 'lote', 'cuenta', 'config'] as const;
export type EntidadDeEventoDePago = (typeof ENTIDADES_DE_EVENTO_DE_PAGO)[number];
export const ACCIONES_DE_PAGO = [
  'programado', 'editado', 'primera_aprobacion', 'aprobado', 'rechazado', 'anulado', 'en_lote', 'sacado_del_lote', 'exportado', 'pagado',
  'fallo', 'comprobante', 'lote_armado', 'lote_anulado', 'lote_cerrado', 'cuenta_creada', 'cuenta_verificada', 'cuenta_desactivada',
  'numero_visto', 'config_cambiada',
] as const;
export type AccionDePago = (typeof ACCIONES_DE_PAGO)[number];

/** Valores iniciales de una empresa nueva (D7): bajos a propósito. En soles y en dólares, los mismos números. */
export const LIMITES_INICIALES_DE_PAGO = {
  maxPorPagoCentimos: 100_000,
  maxPorDiaCentimos: 300_000,
  segundaAprobacionDesdeCentimos: 50_000,
} as const;

/** Un pago con el mismo proveedor y monto, y un vencimiento a esta distancia o menos, se avisa como posible duplicado (§5.8). */
export const DIAS_DE_TOLERANCIA_DE_DUPLICADO = 3;
/** Cuántos pagos se aprueban o rechazan de una vez. */
export const MAXIMO_DE_PAGOS_POR_ACCION = 50;
/** Cuántos hechos trae `pago_ver`. */
export const MAXIMO_DE_EVENTOS_EN_PAGO_VER = 50;
export const MAXIMO_DE_TITULAR = 120;
export const MAXIMO_DE_NUMERO_DE_CUENTA = 40;
export const MAXIMO_DE_CONCEPTO_DE_PAGO = 200;
export const MAXIMO_DE_MOTIVO_DE_PAGO = 300;
export const MAXIMO_DE_HORARIOS = 200;
/** El tope que acepta la base para cualquier límite (S/ 1 000 000 000 en céntimos). */
export const MAXIMO_DE_LIMITE_DE_PAGO_CENTIMOS = 100_000_000_000;

const texto = (max: number) => z.string().trim().max(max);
const dia = z.iso.date();
const montoPositivo = z.number().int().safe().min(1, { error: 'El monto debe ser mayor que cero.' });
const limite = z.number().int().safe().min(1, { error: 'El límite debe ser mayor que cero.' }).max(MAXIMO_DE_LIMITE_DE_PAGO_CENTIMOS, { error: 'El límite es demasiado alto.' });
const motivo = texto(MAXIMO_DE_MOTIVO_DE_PAGO).min(1, { error: 'Indica el motivo.' });
const ids = z
  .array(z.uuid())
  .min(1, { error: 'Elige al menos un pago.' })
  .max(MAXIMO_DE_PAGOS_POR_ACCION, { error: `Elige hasta ${MAXIMO_DE_PAGOS_POR_ACCION} pagos a la vez.` })
  .refine((v) => new Set(v).size === v.length, { error: 'Un pago está repetido en la lista.' });
const algunCambio = (v: Record<string, unknown>) => Object.entries(v).some(([k, x]) => k !== 'id' && x !== undefined);

// --- Cuentas de proveedor ---

export const cuentaDeProveedorSchema = z.strictObject({
  id: z.string(),
  proveedorId: z.string(),
  proveedorNombre: z.string(),
  banco: z.enum(BANCOS_DE_PAGO),
  tipoNumero: z.enum(TIPOS_DE_NUMERO_DE_CUENTA),
  /** Lo único que se ve del número en las listas: las últimas cuatro cifras. */
  ultimos4: z.string(),
  titular: z.string(),
  moneda: z.enum(MONEDAS_DE_PAGO),
  estado: z.enum(ESTADOS_DE_CUENTA_DE_PROVEEDOR),
  /** La cuenta a la que esta reemplaza (pasa a inactiva cuando esta se verifica). */
  reemplazaAId: z.string().nullable(),
  creadaPor: z.string(),
  creadaEn: z.iso.datetime(),
  verificadaPor: z.string().nullable(),
  verificadaEn: z.iso.datetime().nullable(),
  inactivadaEn: z.iso.datetime().nullable(),
  motivoInactivacion: z.string().nullable(),
});
export type CuentaDeProveedorDto = z.infer<typeof cuentaDeProveedorSchema>;

/** La cuenta de destino tal como se ve dentro de un pago: nunca el número. */
export const cuentaDeDestinoSchema = z.strictObject({
  id: z.string(),
  banco: z.enum(BANCOS_DE_PAGO),
  tipoNumero: z.enum(TIPOS_DE_NUMERO_DE_CUENTA),
  ultimos4: z.string(),
  titular: z.string(),
  moneda: z.enum(MONEDAS_DE_PAGO),
  estado: z.enum(ESTADOS_DE_CUENTA_DE_PROVEEDOR),
});
export type CuentaDeDestinoDto = z.infer<typeof cuentaDeDestinoSchema>;

export const listarCuentasDeProveedorSchema = z.strictObject({
  ...paginaSchema.shape,
  proveedorId: z.uuid().optional(),
  /** Sin él, las inactivas no salen. */
  incluirInactivas: z.boolean().default(false),
});

export const guardarCuentaDeProveedorSchema = z.strictObject({
  proveedorId: z.uuid(),
  banco: z.enum(BANCOS_DE_PAGO, { error: 'Ese banco no existe en la lista.' }),
  tipoNumero: z.enum(TIPOS_DE_NUMERO_DE_CUENTA, { error: 'El tipo de número es cuenta, cci o celular.' }),
  /** Solo cifras; los espacios y guiones se quitan. */
  numero: texto(MAXIMO_DE_NUMERO_DE_CUENTA).min(1, { error: 'Indica el número.' }),
  titular: texto(MAXIMO_DE_TITULAR).min(1, { error: 'Indica el titular de la cuenta.' }),
  moneda: z.enum(MONEDAS_DE_PAGO).default('PEN'),
  /** Si cambia la cuenta de un proveedor, la que deja de usarse: pasa a inactiva cuando esta se verifique. */
  reemplazaAId: z.uuid().optional(),
});

export const numeroDeCuentaSchema = z.strictObject({
  id: z.string(),
  banco: z.enum(BANCOS_DE_PAGO),
  tipoNumero: z.enum(TIPOS_DE_NUMERO_DE_CUENTA),
  numero: z.string(),
  titular: z.string(),
  moneda: z.enum(MONEDAS_DE_PAGO),
});
export type NumeroDeCuentaDto = z.infer<typeof numeroDeCuentaSchema>;

export const cuentaVerificadaSchema = z.strictObject({
  cuenta: cuentaDeProveedorSchema,
  /** La cuenta anterior que quedó inactiva al verificar esta, si reemplazaba a una. */
  reemplazadaId: z.string().nullable(),
});

// --- Pagos ---

export const pagoSchema = z.strictObject({
  id: z.string(),
  /** `PAG-2026-0001`. */
  codigo: z.string(),
  numero: z.number().int(),
  anio: z.number().int(),
  deudaId: z.string(),
  deudaCodigo: z.string(),
  /** Lo que falta por pagar de la deuda (total menos lo abonado), sin descontar otros pagos programados. */
  deudaSaldoCentimos: z.number().int(),
  proveedorId: z.string(),
  proveedorNombre: z.string(),
  concepto: z.string(),
  montoCentimos: z.number().int(),
  moneda: z.enum(MONEDAS_DE_PAGO),
  venceEn: z.string(),
  estado: z.enum(ESTADOS_DE_PAGO_A_PROVEEDOR),
  cuentaDestino: cuentaDeDestinoSchema.nullable(),
  /** Quiénes aprobaron en la ronda en curso. */
  aprobadores: z.array(z.string()),
  /** 1, o 2 si el monto llega al umbral de segunda aprobación (y no es el modo de un solo usuario). */
  aprobacionesNecesarias: z.number().int(),
  loteId: z.string().nullable(),
  movimientoId: z.string().nullable(),
  aprobadoEn: z.iso.datetime().nullable(),
  pagadoEn: z.iso.datetime().nullable(),
  rechazadoPor: z.string().nullable(),
  rechazadoEn: z.iso.datetime().nullable(),
  motivoRechazo: z.string().nullable(),
  anuladoPor: z.string().nullable(),
  anuladoEn: z.iso.datetime().nullable(),
  motivoAnulacion: z.string().nullable(),
  creadoPor: z.string(),
  creadoEn: z.iso.datetime(),
});
export type PagoDto = z.infer<typeof pagoSchema>;

export const eventoDePagoSchema = z.strictObject({
  id: z.string(),
  entidad: z.enum(ENTIDADES_DE_EVENTO_DE_PAGO),
  pagoId: z.string().nullable(),
  loteId: z.string().nullable(),
  cuentaId: z.string().nullable(),
  accion: z.enum(ACCIONES_DE_PAGO),
  estadoAnterior: z.string().nullable(),
  estadoNuevo: z.string().nullable(),
  usuarioId: z.string(),
  motivo: z.string().nullable(),
  datos: z.record(z.string(), z.unknown()),
  creadoEn: z.iso.datetime(),
});
export type EventoDePagoDto = z.infer<typeof eventoDePagoSchema>;

export const listarPagosSchema = z
  .strictObject({
    ...paginaSchema.shape,
    estado: z.enum(ESTADOS_DE_PAGO_A_PROVEEDOR).optional(),
    proveedorId: z.uuid().optional(),
    /** Día de vencimiento del pago, desde y hasta (incluidos). */
    desde: dia.optional(),
    hasta: dia.optional(),
    /** Palabras del código, del concepto o del proveedor. */
    buscar: texto(100).optional(),
  })
  .refine((v) => v.desde === undefined || v.hasta === undefined || v.desde <= v.hasta, { error: 'La fecha «desde» no puede ser posterior a «hasta».' });

export const programarPagoSchema = z
  .strictObject({
    /** La deuda por pagar que se paga. Sin ella, se crea la deuda con `proveedorId`, `concepto` y `montoCentimos`. */
    deudaId: z.uuid().optional(),
    proveedorId: z.uuid().optional(),
    concepto: texto(MAXIMO_DE_CONCEPTO_DE_PAGO).min(1, { error: 'Indica el concepto.' }).optional(),
    /** Con deuda, sin indicar: todo lo que queda por pagar de ella. Sin deuda, obligatorio. */
    montoCentimos: montoPositivo.optional(),
    /** Sin indicar: el vencimiento de la deuda o, si no tiene, hoy. */
    venceEn: dia.optional(),
    /** Opcional hasta aprobar; debe ser una cuenta verificada de ese proveedor. */
    cuentaDestinoId: z.uuid().optional(),
    /** Pone `true` quien ya vio el aviso de duplicado y quiere seguir. */
    confirmarDuplicado: z.boolean().default(false),
  })
  .refine((v) => (v.deudaId !== undefined) !== (v.proveedorId !== undefined), { error: 'Indica la deuda por pagar, o el proveedor para crearla.' })
  .refine((v) => v.deudaId !== undefined || (v.concepto !== undefined && v.montoCentimos !== undefined), { error: 'Para crear la deuda indica el concepto y el monto.' });

export const pagoProgramadoSchema = z.strictObject({ pago: pagoSchema, deudaCreada: z.boolean() });

export const editarPagoSchema = z
  .strictObject({
    id: z.uuid(),
    montoCentimos: montoPositivo.optional(),
    concepto: texto(MAXIMO_DE_CONCEPTO_DE_PAGO).min(1, { error: 'Indica el concepto.' }).optional(),
    venceEn: dia.optional(),
    /** `null` quita la cuenta de destino. */
    cuentaDestinoId: z.uuid().nullish(),
  })
  .refine(algunCambio, { error: 'Indica al menos un dato que cambiar.' });

export const anularPagoSchema = z.strictObject({ id: z.uuid(), motivo });

export const aprobarPagosSchema = z.strictObject({ ids });
export const rechazarPagosSchema = z.strictObject({ ids, motivo });

/** Un pago de la lista que no se pudo aprobar o rechazar, con la razón en palabras. */
export const pagoOmitidoSchema = z.strictObject({ id: z.string(), codigo: z.string().nullable(), mensaje: z.string() });
export type PagoOmitidoDto = z.infer<typeof pagoOmitidoSchema>;
/** `pagos`: los que cambiaron (en una primera aprobación de dos siguen `pendiente`). `omitidos`: los que no pasaron las reglas. */
export const resultadoDePagosSchema = z.strictObject({ pagos: z.array(pagoSchema), omitidos: z.array(pagoOmitidoSchema) });

export const pagoConHistorialSchema = z.strictObject({ pago: pagoSchema, eventos: z.array(eventoDePagoSchema) });

// --- Configuración ---

export const limitesDeMonedaSchema = z.strictObject({
  moneda: z.enum(MONEDAS_DE_PAGO),
  maxPorPagoCentimos: z.number().int(),
  maxPorDiaCentimos: z.number().int(),
  segundaAprobacionDesdeCentimos: z.number().int(),
});
export type LimitesDeMonedaDto = z.infer<typeof limitesDeMonedaSchema>;

export const configDePagosSchema = z.strictObject({
  /** El modo de un solo usuario vale para toda la empresa. Un aviso fijo lo recuerda en la pantalla. */
  unSoloUsuario: z.boolean(),
  horarios: z.string().nullable(),
  monedas: z.array(limitesDeMonedaSchema),
  actualizadoPor: z.string().nullable(),
  actualizadoEn: z.iso.datetime().nullable(),
});
export type ConfigDePagosDto = z.infer<typeof configDePagosSchema>;

export const cambiarConfigDePagosSchema = z
  .strictObject({
    /** La moneda cuyos límites cambian: obligatoria si se indica algún límite. */
    moneda: z.enum(MONEDAS_DE_PAGO).optional(),
    maxPorPagoCentimos: limite.optional(),
    maxPorDiaCentimos: limite.optional(),
    segundaAprobacionDesdeCentimos: limite.optional(),
    unSoloUsuario: z.boolean().optional(),
    /** Quien cambia el modo de un solo usuario lo confirma de forma explícita. */
    confirmaModoDeUnSoloUsuario: z.literal(true, { error: 'Para cambiar el modo de un solo usuario confirma con «confirmaModoDeUnSoloUsuario: true».' }).optional(),
    horarios: texto(MAXIMO_DE_HORARIOS).nullish(),
    motivo,
  })
  .refine((v) => [v.maxPorPagoCentimos, v.maxPorDiaCentimos, v.segundaAprobacionDesdeCentimos, v.unSoloUsuario, v.horarios].some((x) => x !== undefined), { error: 'Indica al menos un dato que cambiar.' })
  .refine((v) => v.moneda !== undefined || (v.maxPorPagoCentimos === undefined && v.maxPorDiaCentimos === undefined && v.segundaAprobacionDesdeCentimos === undefined), { error: 'Indica la moneda cuyos límites cambian.' })
  .refine((v) => v.unSoloUsuario === undefined || v.confirmaModoDeUnSoloUsuario === true, { error: 'Para cambiar el modo de un solo usuario confirma con «confirmaModoDeUnSoloUsuario: true».' });

export type CambiarConfigDePagosArgs = z.infer<typeof cambiarConfigDePagosSchema>;

export const contratosDePagos = {
  cuentas_proveedor_listar: contrato(listarCuentasDeProveedorSchema, listadoSchema(cuentaDeProveedorSchema)),
  cuenta_proveedor_guardar: contrato(guardarCuentaDeProveedorSchema, cuentaDeProveedorSchema),
  cuenta_proveedor_verificar: contrato(z.strictObject({ id: z.uuid() }), cuentaVerificadaSchema),
  cuenta_proveedor_desactivar: contrato(z.strictObject({ id: z.uuid(), motivo }), cuentaDeProveedorSchema),
  cuenta_proveedor_ver_numero: contrato(z.strictObject({ id: z.uuid() }), numeroDeCuentaSchema),
  pagos_listar: contrato(listarPagosSchema, listadoSchema(pagoSchema)),
  pago_ver: contrato(z.strictObject({ id: z.uuid() }), pagoConHistorialSchema),
  pago_programar: contrato(programarPagoSchema, pagoProgramadoSchema),
  pago_editar: contrato(editarPagoSchema, pagoSchema),
  pago_anular: contrato(anularPagoSchema, pagoSchema),
  pagos_aprobar: contrato(aprobarPagosSchema, resultadoDePagosSchema),
  pagos_rechazar: contrato(rechazarPagosSchema, resultadoDePagosSchema),
  pagos_config_ver: contrato(z.strictObject({}), configDePagosSchema),
  pagos_config_cambiar: contrato(cambiarConfigDePagosSchema, configDePagosSchema),
} as const;

export const eventosDePagos = {} as const;
