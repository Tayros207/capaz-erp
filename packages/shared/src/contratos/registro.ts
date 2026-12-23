import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { listadoSchema, paginaSchema } from '../listado.js';
import { MOTIVOS_DE_CORRECCION } from './ordenes.js';
import { contratosDeRegistroCierre } from './registro-cierre.js';
import { contratosDeRegistroComprobantes } from './registro-comprobantes.js';
import { contratosDeRegistroPolitica } from './registro-politica.js';
import { contratosDeRegistroEnlaces } from './registro-enlaces.js';
import { contratosDeAnalisisDeTributos } from './registro-analisis-tributos.js';
import { contratosDeRegistroTributos } from './registro-tributos.js';
import { calcularVentaSchema, lineaDeMovimientoSchema, lineasDeMovimientoEntradaSchema, ventaCalculadaSchema } from './registro-lineas.js';

export * from './registro-cierre.js';
export * from './registro-comprobantes.js';
export * from './registro-enlaces.js';
export * from './registro-politica.js';
export * from './registro-analisis-tributos.js';
export * from './registro-tributos.js';
export * from './fiscal.js';
export * from './registro-lineas.js';

// Contratos del área «registro» (Finanzas ligeras): un contrato por herramienta (`entidad_accion`) y un
// esquema por evento (`entidad.hecho`). Solo el carril de esta área edita este archivo.
// Dinero siempre en céntimos enteros; los días (`AAAA-MM-DD`) son el día contable de la empresa.

export const TIPOS_DE_CUENTA = ['caja', 'banco', 'billetera'] as const;
export const TIPOS_DE_MOVIMIENTO = ['ingreso', 'egreso'] as const;
export const MEDIOS_DE_PAGO = ['efectivo', 'transferencia', 'yape', 'plin', 'tarjeta', 'otro'] as const;
export const ORIGENES_DE_MOVIMIENTO = ['teclado', 'voz', 'agente', 'regla', 'conector', 'importacion', 'modulo'] as const;
export const TIPOS_DE_DEUDA = ['por_cobrar', 'por_pagar'] as const;
export const ESTADOS_DE_DEUDA = ['pendiente', 'parcial', 'pagada', 'anulada'] as const;
export const ESTADOS_DE_MOVIMIENTO = ['activo', 'anulado'] as const;
export const FILTROS_DE_MOVIMIENTOS = ['activos', 'anulados', 'todos'] as const;
export const FILTROS_DE_DEUDAS = ['abiertas', 'vencidas', 'pagadas', 'anuladas', 'todas'] as const;
/** El resumen abarca como mucho un año (bisiesto incluido). */
export const MAXIMO_DE_DIAS_DEL_RESUMEN = 366;

const texto = (max: number) => z.string().trim().max(max);
const soloId = z.strictObject({ id: z.uuid() });
const dia = z.iso.date();
const positivo = z.number().int().safe().min(1, { error: 'El monto debe ser mayor que cero.' });
const motivo = texto(300).min(1, { error: 'Indica el motivo.' });
const nombre = texto(80).min(1, { error: 'El nombre es obligatorio.' });
const algunCambio = (v: Record<string, unknown>) => Object.entries(v).some(([k, x]) => k !== 'id' && x !== undefined);
const SIN_CAMBIOS = { error: 'Indica al menos un dato que cambiar.' };

export const cuentaSchema = z.strictObject({
  id: z.string(),
  nombre: z.string(),
  tipo: z.enum(TIPOS_DE_CUENTA),
  sucursalId: z.string().nullable(),
  esPrincipal: z.boolean(),
  saldoInicialCentimos: z.number().int(),
  saldoCentimos: z.number().int(),
  archivadoEn: z.iso.datetime().nullable(),
  creadoEn: z.iso.datetime(),
  actualizadoEn: z.iso.datetime(),
});
export type CuentaDto = z.infer<typeof cuentaSchema>;

export const categoriaSchema = z.strictObject({
  id: z.string(),
  nombre: z.string(),
  tipo: z.enum(TIPOS_DE_MOVIMIENTO),
  archivadoEn: z.iso.datetime().nullable(),
});
export type CategoriaDto = z.infer<typeof categoriaSchema>;

export const movimientoSchema = z.strictObject({
  id: z.string(),
  codigo: z.string(),
  numero: z.number().int(),
  anio: z.number().int(),
  tipo: z.enum(TIPOS_DE_MOVIMIENTO),
  fecha: dia,
  montoCentimos: z.number().int(),
  cuentaId: z.string(),
  cuentaNombre: z.string(),
  categoriaId: z.string().nullable(),
  categoriaNombre: z.string().nullable(),
  contactoId: z.string().nullable(),
  contactoNombre: z.string().nullable(),
  medioDePago: z.enum(MEDIOS_DE_PAGO),
  descripcion: z.string().nullable(),
  deudaId: z.string().nullable(),
  /** Si es un abono: el código de su deuda (`CXC-2026-0166`). `null` si no es abono. */
  deudaCodigo: z.string().nullable(),
  /** Si es un abono: el concepto de su deuda (de qué fue el pago). `null` si no es abono. */
  deudaConcepto: z.string().nullable(),
  /** Si la deuda del abono nació de un pedido: su id, para decir qué trabajo es. */
  deudaPedidoId: z.string().nullable(),
  sucursalId: z.string().nullable(),
  /** Identificador común de las dos patas de una transferencia entre cuentas; `null` si no es una pata. */
  transferenciaId: z.string().nullable(),
  /** `true` si se puede corregir (activo, suelto, no es abono ni nació en otro módulo). La web no ve `origen_ref`. */
  corregible: z.boolean(),
  /** Id de la raíz de la cadena de correcciones; `null` si este movimiento no nació de una corrección. */
  correccionDe: z.string().nullable(),
  /** Para un movimiento anulado: la versión vigente de su cadena de correcciones, si la hay. */
  reemplazadoPor: z.strictObject({ id: z.string(), codigo: z.string() }).nullable(),
  /** Productos del movimiento (vacío si se anotó solo el monto). Con líneas, el monto es la suma de sus subtotales. */
  lineas: z.array(lineaDeMovimientoSchema),
  origen: z.enum(ORIGENES_DE_MOVIMIENTO),
  estado: z.enum(ESTADOS_DE_MOVIMIENTO),
  anuladoEn: z.iso.datetime().nullable(),
  motivoAnulacion: z.string().nullable(),
  creadoPor: z.string(),
  creadoEn: z.iso.datetime(),
});
export type MovimientoDto = z.infer<typeof movimientoSchema>;

/**
 * Una fila «Por trabajo» de `movimientos_listar` (con `agrupar`): los pagos vigentes de una deuda que cumplen los filtros,
 * juntos. La fila es su pago más reciente. Nadie suma lo que no puede ver: con alcance «propios» cuentan solo sus pagos
 * (y los de las deudas que anotó él mismo, como en `deuda_ver`).
 */
export const grupoDeDeudaSchema = z.strictObject({
  tipo: z.enum(TIPOS_DE_DEUDA),
  /** Pagos vigentes de la deuda que cumplen los filtros del listado. */
  pagos: z.number().int(),
  /** Suma de esos pagos. */
  sumaCentimos: z.number().int(),
  /** Pagos vigentes de la deuda que la persona puede ver, sin mirar los filtros (fechas, cuenta, tipo…). */
  pagosEnTotal: z.number().int(),
  /** Nombres de las cuentas y medios de pago distintos de los pagos que cumplen los filtros, en orden alfabético. */
  cuentas: z.array(z.string()),
  medios: z.array(z.enum(MEDIOS_DE_PAGO)),
  /** Total vigente y lo que falta de la deuda; `null` si la persona no puede ver la deuda en `deuda_ver`. */
  totalCentimos: z.number().int().nullable(),
  saldoCentimos: z.number().int().nullable(),
});
export type GrupoDeDeudaDto = z.infer<typeof grupoDeDeudaSchema>;

/** Un movimiento de `movimientos_listar`: `grupo` solo en las filas «Por trabajo»; en cualquier otro caso, `null`. */
export const movimientoDeListadoSchema = z.strictObject({ ...movimientoSchema.shape, grupo: grupoDeDeudaSchema.nullable() });
export type MovimientoDeListadoDto = z.infer<typeof movimientoDeListadoSchema>;

export const deudaSchema = z.strictObject({
  id: z.string(),
  codigo: z.string(),
  numero: z.number().int(),
  anio: z.number().int(),
  tipo: z.enum(TIPOS_DE_DEUDA),
  contactoId: z.string(),
  contactoNombre: z.string(),
  concepto: z.string(),
  totalCentimos: z.number().int(),
  abonadoCentimos: z.number().int(),
  saldoCentimos: z.number().int(),
  fecha: dia,
  venceEn: dia.nullable(),
  /** Abierta (`pendiente` o `parcial`) y con `venceEn` anterior al día de hoy de la empresa. */
  vencida: z.boolean(),
  estado: z.enum(ESTADOS_DE_DEUDA),
  origenTipo: z.string().nullable(),
  origenId: z.string().nullable(),
  sucursalId: z.string().nullable(),
  notas: z.string().nullable(),
  /** Pago fijo de cada mes (solo las deudas por pagar): `deudas_copiar_fijos` lo copia al mes siguiente. */
  fijo: z.boolean(),
  anuladoEn: z.iso.datetime().nullable(),
  motivoAnulacion: z.string().nullable(),
  creadoPor: z.string(),
  creadoEn: z.iso.datetime(),
  actualizadoEn: z.iso.datetime(),
});
export type DeudaDto = z.infer<typeof deudaSchema>;

/**
 * Un ajuste del total de una deuda (inmutable): monto con signo, quién, cuándo y por qué. `aFavorCentimos` es lo que el
 * cliente pagó de más con el total nuevo: queda a su favor y no se devuelve (adaptación contable interna).
 */
export const ajusteDeDeudaSchema = z.strictObject({
  id: z.string(),
  deudaId: z.string(),
  deudaCodigo: z.string(),
  montoCentimos: z.number().int(),
  totalAnteriorCentimos: z.number().int(),
  totalNuevoCentimos: z.number().int(),
  aFavorCentimos: z.number().int(),
  motivoCodigo: z.enum(MOTIVOS_DE_CORRECCION),
  motivoTexto: z.string().nullable(),
  origenRef: z.string().nullable(),
  creadoPor: z.string(),
  creadoPorNombre: z.string().nullable(),
  creadoEn: z.iso.datetime(),
});
export type AjusteDeDeudaDto = z.infer<typeof ajusteDeDeudaSchema>;

export const deudaConAbonosSchema = z.strictObject({
  ...deudaSchema.shape,
  abonos: z.array(movimientoSchema),
  /** Ajustes del total, del más reciente al más antiguo. */
  ajustes: z.array(ajusteDeDeudaSchema),
  /** Total con que nació la deuda: el total actual menos la suma de los ajustes. */
  totalOriginalCentimos: z.number().int(),
  /** Derivado del último ajuste: lo pagado de más que queda a favor del cliente (no se devuelve). */
  aFavorCentimos: z.number().int(),
});
export type DeudaConAbonosDto = z.infer<typeof deudaConAbonosSchema>;

export const crearCuentaSchema = z.strictObject({
  nombre,
  tipo: z.enum(TIPOS_DE_CUENTA),
  sucursalId: z.uuid().nullish(),
  saldoInicialCentimos: z.number().int().safe().default(0),
});
export const editarCuentaSchema = z
  .strictObject({ id: z.uuid(), nombre: nombre.optional(), tipo: z.enum(TIPOS_DE_CUENTA).optional(), sucursalId: z.uuid().nullish() })
  .refine(algunCambio, SIN_CAMBIOS);

export const registrarMovimientoSchema = z.strictObject({
  tipo: z.enum(TIPOS_DE_MOVIMIENTO),
  montoCentimos: positivo,
  fecha: dia.optional(),
  cuentaId: z.uuid().optional(),
  categoriaId: z.uuid().nullish(),
  contactoId: z.uuid().nullish(),
  medioDePago: z.enum(MEDIOS_DE_PAGO).default('efectivo'),
  descripcion: texto(500).nullish(),
  sucursalId: z.uuid().nullish(),
  origen: z.enum(ORIGENES_DE_MOVIMIENTO).default('teclado'),
  origenRef: texto(200).optional(),
  /** Productos con cantidad y precio. Si vienen, `montoCentimos` debe ser la suma de sus subtotales. */
  lineas: lineasDeMovimientoEntradaSchema.optional(),
});

export const transferirCuentasSchema = z.strictObject({
  origenId: z.uuid(),
  destinoId: z.uuid(),
  montoCentimos: positivo,
  fecha: dia.optional(),
  nota: texto(500).nullish(),
});
export const transferenciaSchema = z.strictObject({ transferenciaId: z.string(), egreso: movimientoSchema, ingreso: movimientoSchema });
export type TransferenciaDto = z.infer<typeof transferenciaSchema>;

/** Corregir un movimiento ya guardado: se indica solo lo que cambia. El tipo (ingreso o egreso) no se corrige: se anula y se registra de nuevo. */
export const corregirMovimientoSchema = z
  .strictObject({
    id: z.uuid(),
    /** Opcional: el servidor ya anota qué cambió. */
    motivo: motivo.optional(),
    montoCentimos: positivo.optional(),
    fecha: dia.optional(),
    cuentaId: z.uuid().optional(),
    categoriaId: z.uuid().nullish(),
    contactoId: z.uuid().nullish(),
    medioDePago: z.enum(MEDIOS_DE_PAGO).optional(),
    descripcion: texto(500).nullish(),
    /** La lista completa de productos que debe quedar (vacía = quitarlos todos). Sin indicarla, se conservan. */
    lineas: lineasDeMovimientoEntradaSchema.optional(),
  })
  .refine((v) => Object.entries(v).some(([k, x]) => k !== 'id' && k !== 'motivo' && x !== undefined), SIN_CAMBIOS);
/** Lo que deja una corrección: el movimiento anulado y el nuevo que lo reemplaza. */
export const correccionDeMovimientoSchema = z.strictObject({ anulado: movimientoSchema, nuevo: movimientoSchema });
export type CorreccionDeMovimientoDto = z.infer<typeof correccionDeMovimientoSchema>;

/** Categoría reservada de las dos patas de una transferencia: no se crea, edita, archiva ni se usa a mano. */
export const NOMBRE_DE_CATEGORIA_DE_TRANSFERENCIA = 'Transferencia';

export const listarMovimientosSchema = z.strictObject({
  ...paginaSchema.shape,
  desde: dia.optional(),
  hasta: dia.optional(),
  tipo: z.enum(TIPOS_DE_MOVIMIENTO).optional(),
  cuentaId: z.uuid().optional(),
  categoriaId: z.uuid().optional(),
  contactoId: z.uuid().optional(),
  deudaId: z.uuid().optional(),
  estado: z.enum(FILTROS_DE_MOVIMIENTOS).default('activos'),
  /**
   * «Por trabajo»: los pagos vigentes de una misma deuda salen en UNA fila (la de su pago más reciente dentro de los
   * filtros) con `grupo`. El orden y el cursor `(fecha, id)` no cambian. Solo agrupa con `estado: 'activos'`.
   */
  agrupar: z.boolean().default(false),
});

export const crearDeudaSchema = z
  .strictObject({
    tipo: z.enum(TIPOS_DE_DEUDA),
    contactoId: z.uuid(),
    concepto: texto(200).min(1, { error: 'Indica el concepto.' }),
    totalCentimos: positivo,
    fecha: dia.optional(),
    venceEn: dia.nullish(),
    sucursalId: z.uuid().nullish(),
    notas: texto(2000).nullish(),
    fijo: z.boolean().optional(),
    origenTipo: texto(40).min(1).optional(),
    origenId: texto(100).min(1).optional(),
  })
  .refine((v) => (v.origenTipo === undefined) === (v.origenId === undefined), { error: 'El origen se indica completo (tipo e identificador) o no se indica.' })
  .refine((v) => v.fijo !== true || (v.venceEn !== undefined && v.venceEn !== null), { error: 'Un pago fijo necesita fecha de vencimiento.', path: ['venceEn'] });
export const listarDeudasSchema = z
  .strictObject({
    ...paginaSchema.shape,
    tipo: z.enum(TIPOS_DE_DEUDA),
    estado: z.enum(FILTROS_DE_DEUDAS).default('abiertas'),
    contactoId: z.uuid().optional(),
    /** Solo las deudas que nacieron de ese documento de otro módulo (p. ej. `pedido` + id): los dos o ninguno. */
    origenTipo: texto(40).min(1).optional(),
    origenId: texto(100).min(1).optional(),
  })
  .refine((v) => (v.origenTipo === undefined) === (v.origenId === undefined), { error: 'El origen lleva tipo e identificador, los dos o ninguno.' });
export const editarDeudaSchema = z
  .strictObject({ id: z.uuid(), concepto: texto(200).min(1, { error: 'Indica el concepto.' }).optional(), venceEn: dia.nullish(), notas: texto(2000).nullish(), fijo: z.boolean().optional() })
  .refine(algunCambio, SIN_CAMBIOS);
/**
 * Ajusta el total de una deuda viva sin anularla ni tocar lo abonado. `nuevoTotalCentimos` es el total que debe tener la
 * venta (mayor que cero: para dejarla en cero se anula). Si es menor que lo ya abonado, la deuda queda en lo abonado
 * (pagada) y la diferencia es el excedente a favor del cliente. `origenRef` (p. ej. `pedido:<id>:v2`) vuelve idempotente la llamada.
 */
export const ajustarDeudaSchema = z.strictObject({
  id: z.uuid(),
  nuevoTotalCentimos: positivo,
  motivoCodigo: z.enum(MOTIVOS_DE_CORRECCION),
  motivoTexto: texto(300).optional(),
  origenRef: texto(150).min(1).optional(),
  /** Nuevo vencimiento (o `null` para quitarlo); opcional. */
  venceEn: dia.nullish(),
  /** Nuevo cliente de la deuda; solo si no tiene abonos. */
  contactoId: z.uuid().optional(),
});
export const abonarDeudaSchema = z.strictObject({
  id: z.uuid(),
  montoCentimos: positivo,
  fecha: dia.optional(),
  cuentaId: z.uuid().optional(),
  medioDePago: z.enum(MEDIOS_DE_PAGO).default('efectivo'),
  descripcion: texto(500).nullish(),
  origen: z.enum(ORIGENES_DE_MOVIMIENTO).default('teclado'),
});

export const crearDeudaConAdelantoSchema = z
  .strictObject({
    tipo: z.enum(TIPOS_DE_DEUDA),
    contactoId: z.uuid(),
    concepto: texto(200).min(1, { error: 'Indica el concepto.' }),
    totalCentimos: positivo,
    adelantoCentimos: positivo,
    fecha: dia.optional(),
    venceEn: dia.nullish(),
    cuentaId: z.uuid().optional(),
    medioDePago: z.enum(MEDIOS_DE_PAGO).default('efectivo'),
    sucursalId: z.uuid().nullish(),
    notas: texto(2000).nullish(),
    origen: z.enum(ORIGENES_DE_MOVIMIENTO).default('teclado'),
    /** De dónde nace la deuda (p. ej. una orden de producción), para que el módulo de origen la encuentre después. */
    origenTipo: texto(40).min(1).optional(),
    origenId: texto(100).min(1).optional(),
  })
  // Una orden de producción puede nacer pagada del todo (el cliente canceló al encargarla): sin esta excepción no habría
  // deuda, ni pago anotado en ella, ni constancia de cancelación. En lo demás, pagar todo se anota como deuda y abono.
  .refine((v) => v.adelantoCentimos < v.totalCentimos || (v.origenTipo === 'produccion' && v.adelantoCentimos === v.totalCentimos), { error: 'El adelanto debe ser menor que el total.' })
  .refine((v) => (v.origenTipo === undefined) === (v.origenId === undefined), { error: 'El origen se indica completo (tipo e identificador) o no se indica.' });

export const cajaDelDiaSchema = z.strictObject({
  fecha: dia,
  cuentas: z.array(
    z.strictObject({
      cuentaId: z.string(),
      nombre: z.string(),
      saldoInicialCentimos: z.number().int(),
      ingresosCentimos: z.number().int(),
      egresosCentimos: z.number().int(),
      /** Entradas menos salidas por transferencias entre cuentas del día: no son ingresos ni egresos, pero mueven el saldo. */
      transferenciasNetasCentimos: z.number().int(),
      saldoFinalCentimos: z.number().int(),
      movimientos: z.number().int(),
    }),
  ),
  totalIngresosCentimos: z.number().int(),
  totalEgresosCentimos: z.number().int(),
});
export type CajaDelDiaDto = z.infer<typeof cajaDelDiaSchema>;

const DIA_EN_MS = 86_400_000;
/** Días entre dos fechas `AAAA-MM-DD` (las dos incluidas). Las fechas ISO se comparan en UTC: sin zonas. */
export const diasDelRango = (desde: string, hasta: string): number => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DIA_EN_MS) + 1;

export const pedirResumenSchema = z
  .strictObject({ desde: dia, hasta: dia })
  .refine((v) => v.hasta >= v.desde, { error: 'La fecha final no puede ser anterior a la inicial.' })
  .refine((v) => v.hasta < v.desde || diasDelRango(v.desde, v.hasta) <= MAXIMO_DE_DIAS_DEL_RESUMEN, { error: `El resumen abarca como máximo ${MAXIMO_DE_DIAS_DEL_RESUMEN} días.` });
export const resumenDeRegistroSchema = z.strictObject({
  desde: dia,
  hasta: dia,
  ingresosCentimos: z.number().int(),
  egresosCentimos: z.number().int(),
  netoCentimos: z.number().int(),
  porCobrarCentimos: z.number().int(),
  porPagarCentimos: z.number().int(),
  vencidasPorCobrar: z.number().int(),
  vencidasPorCobrarCentimos: z.number().int(),
  vencidasPorPagar: z.number().int(),
  porCategoria: z.array(z.strictObject({ categoriaId: z.string().nullable(), nombre: z.string(), tipo: z.enum(TIPOS_DE_MOVIMIENTO), totalCentimos: z.number().int() })),
});
export type ResumenDeRegistroDto = z.infer<typeof resumenDeRegistroSchema>;

/**
 * Cobertura del mes: cuánto de los pagos del mes (deudas por pagar no anuladas con vencimiento en el mes, sean pagos fijos o
 * compras a crédito) cubren los ingresos del mes (sin transferencias ni diferencias de caja). El año va desde 1900.
 */
export const pedirCoberturaDelMesSchema = z.strictObject({ mes: z.string().regex(/^(19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/, { error: 'El mes va como AAAA-MM.' }).optional() });
export const coberturaDelMesSchema = z.strictObject({
  mes: z.string(),
  desde: dia,
  hasta: dia,
  ingresosCentimos: z.number().int(),
  compromisosCentimos: z.number().int(),
  compromisosPagadosCentimos: z.number().int(),
  faltaCentimos: z.number().int().nonnegative(),
  /** `null` si no hay pagos (compromisos) del mes. */
  porcentaje: z.number().int().nullable(),
  compromisos: z.number().int(),
});
export type CoberturaDelMesDto = z.infer<typeof coberturaDelMesSchema>;

/** Copia al mes indicado los pagos fijos (deudas por pagar marcadas «fijo») que vencían el mes anterior. */
export const copiarFijosSchema = z.strictObject({ mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'El mes va como AAAA-MM.' }).optional() });
export const fijosCopiadosSchema = z.strictObject({
  mes: z.string(),
  mesOrigen: z.string(),
  creadas: z.number().int(),
  yaExistian: z.number().int(),
  totalCentimos: z.number().int(),
  deudas: z.array(deudaSchema).max(100),
});
export type FijosCopiadosDto = z.infer<typeof fijosCopiadosSchema>;

export const contratosDeRegistro = {
  ...contratosDeRegistroCierre,
  ...contratosDeRegistroComprobantes,
  ...contratosDeRegistroPolitica,
  ...contratosDeRegistroEnlaces,
  ...contratosDeRegistroTributos,
  ...contratosDeAnalisisDeTributos,
  registro_iniciar: contrato(z.strictObject({}), z.strictObject({ cuentasCreadas: z.number().int(), categoriasCreadas: z.number().int() })),
  cuentas_listar: contrato(z.strictObject({ incluirArchivadas: z.boolean().default(false) }), listadoSchema(cuentaSchema)),
  cuenta_crear: contrato(crearCuentaSchema, cuentaSchema),
  cuenta_editar: contrato(editarCuentaSchema, cuentaSchema),
  cuenta_archivar: contrato(soloId, cuentaSchema),
  cuenta_marcar_principal: contrato(soloId, cuentaSchema),
  categorias_listar: contrato(z.strictObject({ tipo: z.enum(TIPOS_DE_MOVIMIENTO).optional(), incluirArchivadas: z.boolean().default(false) }), listadoSchema(categoriaSchema)),
  categoria_crear: contrato(z.strictObject({ nombre, tipo: z.enum(TIPOS_DE_MOVIMIENTO) }), categoriaSchema),
  categoria_editar: contrato(z.strictObject({ id: z.uuid(), nombre }), categoriaSchema),
  categoria_archivar: contrato(soloId, categoriaSchema),
  movimiento_registrar: contrato(registrarMovimientoSchema, movimientoSchema),
  movimiento_ver: contrato(soloId, movimientoSchema),
  movimientos_listar: contrato(listarMovimientosSchema, listadoSchema(movimientoDeListadoSchema)),
  cuentas_transferir: contrato(transferirCuentasSchema, transferenciaSchema),
  movimiento_anular: contrato(z.strictObject({ id: z.uuid(), motivo }), movimientoSchema),
  movimiento_corregir: contrato(corregirMovimientoSchema, correccionDeMovimientoSchema),
  movimiento_restaurar: contrato(soloId, movimientoSchema),
  deuda_crear: contrato(crearDeudaSchema, deudaSchema),
  deuda_ver: contrato(soloId, deudaConAbonosSchema),
  deudas_listar: contrato(listarDeudasSchema, listadoSchema(deudaSchema)),
  deuda_editar: contrato(editarDeudaSchema, deudaSchema),
  deuda_ajustar: contrato(ajustarDeudaSchema, z.strictObject({ deuda: deudaSchema, ajuste: ajusteDeDeudaSchema.nullable(), aFavorCentimos: z.number().int(), yaAplicado: z.boolean() })),
  deuda_ajustes_listar: contrato(z.strictObject({ origenRefs: z.array(texto(150).min(1)).min(1).max(100) }), z.strictObject({ items: z.array(ajusteDeDeudaSchema) })),
  deuda_abonar: contrato(abonarDeudaSchema, z.strictObject({ deuda: deudaSchema, movimiento: movimientoSchema })),
  deuda_crear_con_adelanto: contrato(crearDeudaConAdelantoSchema, z.strictObject({ deuda: deudaSchema, movimiento: movimientoSchema })),
  deuda_anular: contrato(z.strictObject({ id: z.uuid(), motivo }), deudaSchema),
  deuda_anular_con_pagos: contrato(z.strictObject({ id: z.uuid(), motivo }), deudaSchema),
  deudas_copiar_fijos: contrato(copiarFijosSchema, fijosCopiadosSchema),
  caja_del_dia: contrato(z.strictObject({ fecha: dia.optional(), cuentaId: z.uuid().optional() }), cajaDelDiaSchema),
  registro_resumen: contrato(pedirResumenSchema, resumenDeRegistroSchema),
  venta_calcular: contrato(calcularVentaSchema, ventaCalculadaSchema),
  registro_cobertura_del_mes: contrato(pedirCoberturaDelMesSchema, coberturaDelMesSchema),
} as const;

export const eventosDeRegistro = {
  'movimiento.registrado': z.strictObject({ id: z.string(), codigo: z.string(), tipo: z.enum(['ingreso', 'egreso']), montoCentimos: z.number().int(), fecha: z.iso.date(), cuentaId: z.string(), contactoId: z.string().nullable(), deudaId: z.string().nullable() }),
  'movimiento.anulado': z.strictObject({ id: z.string(), codigo: z.string(), deudaId: z.string().nullable() }),
  'movimiento.restaurado': z.strictObject({ id: z.string(), codigo: z.string(), tipo: z.enum(['ingreso', 'egreso']), montoCentimos: z.number().int(), fecha: z.iso.date(), cuentaId: z.string(), contactoId: z.string().nullable(), deudaId: z.string().nullable() }),
  'deuda.creada': z.strictObject({ id: z.string(), codigo: z.string(), tipo: z.enum(['por_cobrar', 'por_pagar']), contactoId: z.string(), totalCentimos: z.number().int(), venceEn: z.iso.date().nullable(), origenTipo: z.string().nullable(), origenId: z.string().nullable() }),
  'deuda.abonada': z.strictObject({ id: z.string(), codigo: z.string(), movimientoId: z.string(), montoCentimos: z.number().int(), saldoCentimos: z.number().int() }),
  'deuda.pagada': z.strictObject({ id: z.string(), codigo: z.string(), tipo: z.enum(['por_cobrar', 'por_pagar']), contactoId: z.string(), totalCentimos: z.number().int() }),
  'deuda.anulada': z.strictObject({ id: z.string(), codigo: z.string() }),
  'deuda.ajustada': z.strictObject({ id: z.string(), codigo: z.string(), montoCentimos: z.number().int(), totalAnteriorCentimos: z.number().int(), totalNuevoCentimos: z.number().int(), aFavorCentimos: z.number().int() }),
} as const;
