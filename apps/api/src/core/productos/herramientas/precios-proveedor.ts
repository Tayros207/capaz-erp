import { exito, MAXIMO_DE_PRECIOS_DE_PROVEEDOR, rechazo, type PrecioDeProveedorDto } from '@capaz/shared';
import { normalizarNombre, textoOpcional } from '../../clientes/domain/normalizacion.js';
import { verCliente } from '../../clientes/repositories/clientes.repository.js';
import { hoyDeLaEmpresa } from '../../empresas/hoy.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { porUnidadDiezmilesimas, resolverContenido } from '../domain/precio-proveedor.js';
import { listarUnidades } from '../repositories/maestros-productos.repository.js';
import {
  anularPrecio,
  bloquearProducto,
  consultarPrecios,
  insertarPrecio,
  precioDelDia,
  type NuevoPrecio,
  type PrecioConNombres,
  type PrecioGuardado,
} from '../repositories/precios-proveedor.repository.js';

// Precios de compra por proveedor (0050): consultar, anotar y anular.

const ID_EJEMPLO = '0192f0c4-7b1e-7000-8000-000000000001';

const aDto = (f: PrecioConNombres): PrecioDeProveedorDto => ({
  id: f.id,
  productoId: f.producto_id,
  productoNombre: f.producto_nombre,
  productoTipo: f.producto_tipo,
  productoUnidad: f.producto_unidad,
  proveedorId: f.proveedor_id,
  proveedorNombre: f.proveedor_nombre,
  codigoProveedor: f.codigo_proveedor,
  descripcionProveedor: f.descripcion_proveedor,
  presentacion: f.presentacion,
  contenidoMilesimas: Number(f.contenido_milesimas),
  cantidadMinimaMilesimas: Number(f.cantidad_minima_milesimas),
  precioMilesimas: Number(f.precio_milesimas),
  porUnidadDiezmilesimas: porUnidadDiezmilesimas(Number(f.precio_milesimas), Number(f.contenido_milesimas)),
  moneda: f.moneda,
  incluyeIgv: f.incluye_igv,
  vigenteDesde: f.vigente_desde,
  nota: f.nota,
  estado: f.estado,
  anuladoEn: f.anulado_en === null ? null : new Date(f.anulado_en).toISOString(),
  creadoEn: new Date(f.creado_en).toISOString(),
});

/** El precio recién escrito, como lo ve la consulta (con nombres y estado). */
async function precioPorId(tx: Transaccion, ctx: ContextoDeHerramienta, id: string): Promise<PrecioDeProveedorDto | null> {
  const [fila] = await consultarPrecios(tx, ctx, { hoy: (await hoyDeLaEmpresa(tx)).dia, id, incluirHistorial: true, limite: 1 });
  return fila ? aDto(fila) : null;
}

export const preciosProveedorListar = definirHerramienta('precios_proveedor_listar', {
  modulo: 'core',
  permiso: 'productos:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver precios de compra por proveedor',
    paraQueSirve: 'Muestra cuánto cobra cada proveedor por un producto o servicio, por presentación y por unidad, del más barato al más caro. No es el precio de venta ni el stock.',
    cuandoUsarla: 'Cuando quieres saber a cuánto está un papel o un servicio, o comparar proveedores antes de cotizar o comprar.',
    campos: [
      { nombre: 'buscar', queSeAnota: 'Palabras del producto, del proveedor o de su código (opcional).', ejemplo: 'couché 150' },
      { nombre: 'productoId', queSeAnota: 'Solo los de un producto (opcional).', ejemplo: ID_EJEMPLO },
      { nombre: 'proveedorId', queSeAnota: 'Solo los de un proveedor (opcional).', ejemplo: ID_EJEMPLO },
      { nombre: 'incluirHistorial', queSeAnota: 'true para ver también los precios anteriores y anulados.', ejemplo: 'false' },
    ],
    ejemploTecleado: 'a cuánto está el papel couché 150',
    ejemploHablado: 'qué proveedor me vende más barato el folcote',
    erroresComunes: ['Compara solo precios de la misma moneda y con el mismo trato del IGV.'],
    relacionadas: ['precio_proveedor_anotar', 'compras_costos_por_articulo'],
  },
  async ejecutar(args, ctx, tx) {
    const filas = await consultarPrecios(tx, ctx, {
      hoy: (await hoyDeLaEmpresa(tx)).dia,
      ...(args.productoId && { productoId: args.productoId }),
      ...(args.proveedorId && { proveedorId: args.proveedorId }),
      palabras: normalizarNombre(args.buscar ?? '').split(' ').filter(Boolean),
      incluirHistorial: args.incluirHistorial,
      limite: MAXIMO_DE_PRECIOS_DE_PROVEEDOR + 1,
    });
    return exito({ items: filas.slice(0, MAXIMO_DE_PRECIOS_DE_PROVEEDOR).map(aDto), truncado: filas.length > MAXIMO_DE_PRECIOS_DE_PROVEEDOR });
  },
});

const mismoPrecio = (a: PrecioGuardado, b: NuevoPrecio): boolean =>
  a.precioMilesimas === b.precioMilesimas &&
  a.moneda === b.moneda &&
  a.incluyeIgv === b.incluyeIgv &&
  a.codigoProveedor === b.codigoProveedor &&
  a.descripcionProveedor === b.descripcionProveedor &&
  a.nota === b.nota;

/** Guarda el precio: el del mismo día se corrige (se anula y se anota de nuevo) y uno idéntico no se repite. */
async function guardar(tx: Transaccion, ctx: ContextoDeHerramienta, d: NuevoPrecio): Promise<{ id: string; resultado: 'nuevo' | 'corregido' | 'sin_cambios' }> {
  const previo = await precioDelDia(tx, ctx, d);
  if (previo && mismoPrecio(previo, d)) return { id: previo.id, resultado: 'sin_cambios' };
  if (previo) await anularPrecio(tx, ctx, previo.id);
  return { id: await insertarPrecio(tx, ctx, d), resultado: previo ? 'corregido' : 'nuevo' };
}

export const precioProveedorAnotar = definirHerramienta('precio_proveedor_anotar', {
  modulo: 'core',
  permiso: 'productos:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Anotar el precio de un proveedor',
    paraQueSirve: 'Guarda cuánto cobra un proveedor por un producto o servicio desde un día. El precio anterior queda como historial. Si ese día ya había uno, lo corrige.',
    cuandoUsarla: 'Cuando un proveedor te dice o te envía un precio, o cuando lo cambia.',
    campos: [
      { nombre: 'productoId', queSeAnota: 'El producto o servicio.', ejemplo: ID_EJEMPLO },
      { nombre: 'proveedorId', queSeAnota: 'El proveedor (un contacto).', ejemplo: ID_EJEMPLO },
      { nombre: 'precioMilesimas', queSeAnota: 'Precio de una presentación, en milésimas (S/ 90.00 → 90000).', ejemplo: '90000' },
      { nombre: 'presentacion', queSeAnota: 'Cómo lo vende: resma, millar, pliego (opcional; por defecto la unidad del producto).', ejemplo: 'resma' },
      { nombre: 'contenidoMilesimas', queSeAnota: 'Cuántas unidades del producto trae, en milésimas (500 → 500000).', ejemplo: '500000' },
      { nombre: 'moneda', queSeAnota: 'PEN, USD o EUR; por defecto PEN.', ejemplo: 'PEN' },
      { nombre: 'incluyeIgv', queSeAnota: 'Si el precio ya trae el IGV; por defecto true.', ejemplo: 'true' },
      { nombre: 'vigenteDesde', queSeAnota: 'Desde qué día rige; por defecto hoy.', ejemplo: '2026-03-14' },
    ],
    ejemploTecleado: 'la resma de 500 pliegos de couché 150 cuesta 90 soles en ese proveedor',
    ejemploHablado: 'el millar de plastificado está a treinta y cinco soles',
    erroresComunes: ['Si la presentación no es la unidad del producto, hay que decir cuántas unidades trae.', 'El producto o el proveedor está archivado.'],
    relacionadas: ['precios_proveedor_listar', 'precio_proveedor_anular', 'productos_crear'],
  },
  auditar: (a, d) => ({
    entidadTipo: 'precio_proveedor',
    entidadId: d?.id,
    resumen: { productoId: a.productoId, proveedorId: a.proveedorId, precioMilesimas: a.precioMilesimas, moneda: a.moneda, resultado: d?.resultado ?? null },
  }),
  async ejecutar(args, ctx, tx) {
    const producto = await bloquearProducto(tx, ctx, args.productoId);
    if (!producto) return rechazo('no_encontrado', 'No existe ese producto.');
    if (producto.archivadoEn) return rechazo('conflicto', `«${producto.nombre}» está archivado: restáuralo para anotarle precios.`);
    const proveedor = await verCliente(tx, ctx, args.proveedorId);
    if (!proveedor) return rechazo('no_encontrado', 'No existe ese proveedor.');
    if (proveedor.archivadoEn || proveedor.fusionadoEn) return rechazo('conflicto', `«${proveedor.nombre}» está archivado o fusionado.`);
    const contenido = resolverContenido({
      unidadBase: producto.unidad,
      presentacion: args.presentacion,
      contenidoMilesimas: args.contenidoMilesimas,
      unidades: await listarUnidades(tx, ctx, producto.id),
    });
    if (!contenido.ok) return rechazo('argumentos_invalidos', contenido.motivo);
    const { id, resultado } = await guardar(tx, ctx, {
      productoId: producto.id,
      proveedorId: proveedor.id,
      presentacion: contenido.presentacion,
      contenidoMilesimas: contenido.contenidoMilesimas,
      cantidadMinimaMilesimas: args.cantidadMinimaMilesimas ?? 1000,
      precioMilesimas: args.precioMilesimas,
      moneda: args.moneda,
      incluyeIgv: args.incluyeIgv,
      vigenteDesde: args.vigenteDesde ?? (await hoyDeLaEmpresa(tx)).dia,
      codigoProveedor: textoOpcional(args.codigoProveedor),
      descripcionProveedor: textoOpcional(args.descripcionProveedor),
      nota: textoOpcional(args.nota),
    });
    return exito({ ...(await precioPorId(tx, ctx, id))!, resultado });
  },
});

export const precioProveedorAnular = definirHerramienta('precio_proveedor_anular', {
  modulo: 'core',
  permiso: 'productos:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Anular un precio de proveedor',
    paraQueSirve: 'Quita de los precios vigentes uno que se anotó mal. No se borra: queda en el historial y vuelve a regir el anterior.',
    cuandoUsarla: 'Cuando un precio se anotó por error.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador del precio.', ejemplo: ID_EJEMPLO }],
    ejemploTecleado: 'anular ese precio, está mal',
    ejemploHablado: 'quita ese precio del proveedor',
    erroresComunes: ['El precio no existe o es de otra empresa.'],
    relacionadas: ['precios_proveedor_listar'],
  },
  auditar: (a) => ({ entidadTipo: 'precio_proveedor', entidadId: a.id }),
  async ejecutar(args, ctx, tx) {
    if (!(await anularPrecio(tx, ctx, args.id))) return rechazo('no_encontrado', 'No existe ese precio.');
    return exito((await precioPorId(tx, ctx, args.id))!);
  },
});

export const HERRAMIENTAS_DE_PRECIOS_DE_PROVEEDOR = [preciosProveedorListar, precioProveedorAnotar, precioProveedorAnular];
