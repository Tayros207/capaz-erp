import type { EntradaDe, PrecioDeProveedorDto } from '@capaz/shared';
import { formatearCantidad } from '../../shared/formato/milesimas.ts';
import { milesimasATexto, type TipoDeProducto } from './logica.ts';

// Lógica pura de los precios de proveedor: textos, formulario y argumentos.

export type Moneda = PrecioDeProveedorDto['moneda'];
export const MONEDA_EN_PALABRAS: Record<Moneda, string> = { PEN: 'Soles', USD: 'Dólares', EUR: 'Euros' };
const SIMBOLO: Record<Moneda, string> = { PEN: 'S/', USD: 'US$', EUR: '€' };

export const formatearEnMoneda = (milesimas: number, moneda: Moneda): string => `${SIMBOLO[moneda]} ${milesimasATexto(milesimas)}`;

/** Diezmilésimas con dos a cuatro decimales: 1800 → «S/ 0.18»; 350 → «S/ 0.035». */
export function formatearPorUnidad(diezmilesimas: number, moneda: Moneda): string {
  const enteros = Math.trunc(diezmilesimas / 10_000).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decimales = String(diezmilesimas % 10_000).padStart(4, '0').replace(/0+$/, '').padEnd(2, '0');
  return `${SIMBOLO[moneda]} ${enteros}.${decimales}`;
}

/** `2026-01-10` → `10/01/2026`, sin pasar por `Date` (correría el día según la zona). */
export const formatearDia = (dia: string): string => dia.split('-').reverse().join('/');

const igual = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** «resma de 500 pliego · desde 10», o «por pliego». */
export function textoDePresentacion(p: PrecioDeProveedorDto): string {
  const base = igual(p.presentacion, p.productoUnidad) ? `por ${p.presentacion}` : `${p.presentacion} de ${formatearCantidad(p.contenidoMilesimas, p.productoUnidad)}`;
  return p.cantidadMinimaMilesimas > 1000 ? `${base} · desde ${formatearCantidad(p.cantidadMinimaMilesimas)}` : base;
}

export const ETIQUETA_DE_ESTADO: Record<PrecioDeProveedorDto['estado'], string> = { vigente: 'Vigente', programado: 'Programado', anterior: 'Anterior', anulado: 'Anulado' };

/** Cuántas unidades trae cada presentación de costumbre, en milésimas; la persona puede cambiarlo. */
export const PRESENTACIONES_COMUNES: ReadonlyArray<{ nombre: string; contenidoMilesimas: number | null }> = [
  { nombre: 'resma', contenidoMilesimas: 500_000 },
  { nombre: 'millar', contenidoMilesimas: 1_000_000 },
  { nombre: 'ciento', contenidoMilesimas: 100_000 },
  { nombre: 'paquete', contenidoMilesimas: null },
  { nombre: 'caja', contenidoMilesimas: null },
  { nombre: 'rollo', contenidoMilesimas: null },
];

export type FormularioDePrecio = {
  producto: { id: string; nombre: string; unidad: string } | null;
  /** Se está creando al vuelo porque no estaba en el catálogo. */
  productoNuevo: { nombre: string; tipo: TipoDeProducto; unidad: string } | null;
  proveedor: { id: string; nombre: string } | null;
  proveedorNuevo: string | null;
  /** Vacío = la unidad del producto. */
  presentacion: string;
  contenidoMilesimas: number | null;
  cantidadMinimaMilesimas: number | null;
  precioMilesimas: number | null;
  moneda: Moneda;
  incluyeIgv: boolean;
  /** Vacío = hoy. */
  vigenteDesde: string;
  codigoProveedor: string;
  descripcionProveedor: string;
  nota: string;
};

export const FORMULARIO_DE_PRECIO_VACIO: FormularioDePrecio = {
  producto: null,
  productoNuevo: null,
  proveedor: null,
  proveedorNuevo: null,
  presentacion: '',
  contenidoMilesimas: null,
  cantidadMinimaMilesimas: null,
  precioMilesimas: null,
  moneda: 'PEN',
  incluyeIgv: true,
  vigenteDesde: '',
  codigoProveedor: '',
  descripcionProveedor: '',
  nota: '',
};

/** El formulario con los datos de un precio ya anotado, para cambiarlo desde hoy. */
export function formularioDesdePrecio(p: PrecioDeProveedorDto): FormularioDePrecio {
  const suelto = igual(p.presentacion, p.productoUnidad);
  return {
    ...FORMULARIO_DE_PRECIO_VACIO,
    producto: { id: p.productoId, nombre: p.productoNombre, unidad: p.productoUnidad },
    proveedor: { id: p.proveedorId, nombre: p.proveedorNombre },
    presentacion: suelto ? '' : p.presentacion,
    contenidoMilesimas: suelto ? null : p.contenidoMilesimas,
    cantidadMinimaMilesimas: p.cantidadMinimaMilesimas > 1000 ? p.cantidadMinimaMilesimas : null,
    precioMilesimas: p.precioMilesimas,
    moneda: p.moneda,
    incluyeIgv: p.incluyeIgv,
    codigoProveedor: p.codigoProveedor ?? '',
    descripcionProveedor: p.descripcionProveedor ?? '',
    nota: p.nota ?? '',
    // Un precio programado se corrige en su fecha; los demás cambian desde hoy.
    vigenteDesde: p.estado === 'programado' ? p.vigenteDesde : '',
  };
}

export const unidadDelFormulario = (f: FormularioDePrecio): string => f.producto?.unidad ?? (f.productoNuevo?.unidad || 'unidad');

export type ErroresDePrecio = Partial<Record<'producto' | 'unidad' | 'proveedor' | 'contenido' | 'precio', string>>;

export function validarPrecio(f: FormularioDePrecio): ErroresDePrecio {
  const e: ErroresDePrecio = {};
  if (!f.producto && !f.productoNuevo?.nombre.trim()) e.producto = 'Elige un producto o servicio, o crea uno.';
  if (f.productoNuevo && !f.productoNuevo.unidad.trim()) e.unidad = 'Indica en qué unidad lo cuentas.';
  if (!f.proveedor && !f.proveedorNuevo?.trim()) e.proveedor = 'Elige un proveedor o crea uno.';
  if (f.precioMilesimas === null || f.precioMilesimas <= 0) e.precio = 'Escribe el precio.';
  if (f.presentacion.trim() && !igual(f.presentacion, unidadDelFormulario(f)) && !f.contenidoMilesimas) e.contenido = 'Indica cuánto trae.';
  return e;
}

export function argumentosDePrecio(f: FormularioDePrecio, productoId: string, proveedorId: string): EntradaDe<'precio_proveedor_anotar'> {
  const otra = f.presentacion.trim() !== '' && !igual(f.presentacion, unidadDelFormulario(f));
  return {
    productoId,
    proveedorId,
    precioMilesimas: f.precioMilesimas ?? 0,
    ...(otra && { presentacion: f.presentacion.trim(), contenidoMilesimas: f.contenidoMilesimas ?? 0 }),
    ...(f.cantidadMinimaMilesimas ? { cantidadMinimaMilesimas: f.cantidadMinimaMilesimas } : {}),
    moneda: f.moneda,
    incluyeIgv: f.incluyeIgv,
    ...(f.vigenteDesde && { vigenteDesde: f.vigenteDesde }),
    codigoProveedor: f.codigoProveedor.trim() || null,
    descripcionProveedor: f.descripcionProveedor.trim() || null,
    nota: f.nota.trim() || null,
  };
}

export const AVISO_DE_RESULTADO = { nuevo: 'Precio anotado.', corregido: 'Precio corregido.', sin_cambios: 'Ese precio ya estaba anotado.' } as const;
