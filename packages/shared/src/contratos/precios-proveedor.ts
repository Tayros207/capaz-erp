import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { MONEDAS } from './maestros-ampliados.js';
import { TIPOS_DE_PRODUCTO } from './productos.js';

// Precios de compra por proveedor (0050): cuánto cobra cada proveedor por un producto o servicio. Es el precio que
// el proveedor publica, por su presentación (resma, millar…); no es el precio de venta ni el stock.

export const MAXIMO_DE_PRECIOS_DE_PROVEEDOR = 500;

/** `programado`: empieza a regir en un día futuro. `anterior`: otro posterior lo reemplazó. */
export const ESTADOS_DE_PRECIO_DE_PROVEEDOR = ['vigente', 'programado', 'anterior', 'anulado'] as const;
export type EstadoDePrecioDeProveedor = (typeof ESTADOS_DE_PRECIO_DE_PROVEEDOR)[number];

const texto = (max: number) => z.string().trim().max(max);
const positivo = (mensaje: string) => z.number().int().safe().min(1, { error: mensaje });

export const precioDeProveedorSchema = z.strictObject({
  id: z.string(),
  productoId: z.string(),
  productoNombre: z.string(),
  productoTipo: z.enum(TIPOS_DE_PRODUCTO),
  /** La unidad en que se cuenta el producto (pliego, unidad…). */
  productoUnidad: z.string(),
  proveedorId: z.string(),
  proveedorNombre: z.string(),
  codigoProveedor: z.string().nullable(),
  descripcionProveedor: z.string().nullable(),
  /** Cómo lo vende el proveedor: resma, millar, pliego… */
  presentacion: z.string(),
  /** Cuántas unidades del producto trae una presentación, en milésimas. */
  contenidoMilesimas: z.number().int(),
  /** Desde cuántas presentaciones rige este precio, en milésimas. */
  cantidadMinimaMilesimas: z.number().int(),
  /** Precio de una presentación, en milésimas de la moneda. */
  precioMilesimas: z.number().int(),
  /** Precio ÷ contenido, en diezmilésimas de la moneda (1800 = 0.1800 por unidad). */
  porUnidadDiezmilesimas: z.number().int(),
  moneda: z.enum(MONEDAS),
  incluyeIgv: z.boolean(),
  vigenteDesde: z.string(),
  nota: z.string().nullable(),
  estado: z.enum(ESTADOS_DE_PRECIO_DE_PROVEEDOR),
  anuladoEn: z.iso.datetime().nullable(),
  creadoEn: z.iso.datetime(),
});
export type PrecioDeProveedorDto = z.infer<typeof precioDeProveedorSchema>;

export const listarPreciosDeProveedorSchema = z.strictObject({
  productoId: z.uuid().optional(),
  proveedorId: z.uuid().optional(),
  /** Palabras del producto, del proveedor, de su descripción o de su código. */
  buscar: texto(100).optional(),
  /** Sin él, solo lo vigente y lo programado. */
  incluirHistorial: z.boolean().default(false),
});

export const anotarPrecioDeProveedorSchema = z.strictObject({
  productoId: z.uuid(),
  proveedorId: z.uuid(),
  precioMilesimas: positivo('El precio debe ser mayor que cero.'),
  /** Sin indicar, la unidad del producto. */
  presentacion: texto(30).min(1).optional(),
  contenidoMilesimas: positivo('Lo que trae la presentación debe ser mayor que cero.').optional(),
  cantidadMinimaMilesimas: positivo('La cantidad mínima debe ser mayor que cero.').optional(),
  moneda: z.enum(MONEDAS).default('PEN'),
  incluyeIgv: z.boolean().default(true),
  /** Sin indicar, hoy. */
  vigenteDesde: z.iso.date().optional(),
  codigoProveedor: texto(60).nullish(),
  descripcionProveedor: texto(200).nullish(),
  nota: texto(500).nullish(),
});

export const precioAnotadoSchema = z.strictObject({
  ...precioDeProveedorSchema.shape,
  /** `corregido`: reemplazó al del mismo día. `sin_cambios`: ya estaba anotado igual. */
  resultado: z.enum(['nuevo', 'corregido', 'sin_cambios']),
});

export const contratosDePreciosDeProveedor = {
  precios_proveedor_listar: contrato(listarPreciosDeProveedorSchema, z.strictObject({ items: z.array(precioDeProveedorSchema), truncado: z.boolean() })),
  precio_proveedor_anotar: contrato(anotarPrecioDeProveedorSchema, precioAnotadoSchema),
  precio_proveedor_anular: contrato(z.strictObject({ id: z.uuid() }), precioDeProveedorSchema),
} as const;

export const eventosDePreciosDeProveedor = {} as const;
