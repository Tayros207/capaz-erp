import type { ClienteDto, ComprobanteDto, DeudaDto, FacturaDto, MovimientoDto, PedidoDeListaDto, Yo } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { accesoA, motivoDeAcceso } from '../../../shared/sesion/acceso.ts';
import { buscarTrabajos, listarDeudas, listarMovimientos, verCajaDelDia } from '../api.ts';
import { deudaConTrabajo, idsDePedidos, movimientoConTrabajo, pedidoDeLaDeuda } from '../logica-trabajos.ts';
import { anuladasDe, cobrosDePedidos, documentoDe, facturasDelMes, saldosDelMes, SIN_EXTRAS, ventasDelMes, type Extras } from './extras.ts';
import { primerDiaMesesAntes, rangoDelMes } from './logica.ts';

// Todo lo que se lee para el Excel del mes. La pantalla pide lo básico; lo demás, recién al descargar.

const PAGINAS = 20;
/** Pedidos, facturas y contactos no se pueden pedir por mes: se recorren enteros. */
const PAGINAS_DE_TODO = 100;

type Pagina<T> = { items: T[]; siguiente: string | null };

/** Todas las páginas hasta el tope; `completo` en falso avisa de que quedó algo fuera. */
async function todas<T>(pedir: (cursor?: string) => Promise<Pagina<T>>, paginas = PAGINAS, basta?: (items: T[]) => boolean): Promise<{ items: T[]; completo: boolean }> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < paginas; i++) {
    const p = await pedir(cursor);
    items.push(...p.items);
    if (!p.siguiente || basta?.(items)) return { items, completo: true };
    cursor = p.siguiente;
  }
  return { items, completo: false };
}

const con = (cursor: string | undefined) => ({ limite: 100, ...(cursor && { cursor }) });

export async function cargarMes(mes: string) {
  const { desde, hasta } = rangoDelMes(mes);
  const movimientos = await todas<MovimientoDto>(async (c) => datosOError(await listarMovimientos({ desde, hasta, estado: 'activos', ...con(c) })));
  const abiertas = (tipo: 'por_cobrar' | 'por_pagar') => todas<DeudaDto>(async (c) => datosOError(await listarDeudas({ tipo, estado: 'abiertas', ...con(c) })));
  const [cobrar, pagar] = await Promise.all([abiertas('por_cobrar'), abiertas('por_pagar')]);
  const deudas = [...cobrar.items, ...pagar.items];
  // El nombre del trabajo sale de Pedidos; sin ese permiso queda el concepto de siempre.
  const trabajos = await buscarTrabajos(idsDePedidos([...movimientos.items.map((m) => m.deudaPedidoId), ...deudas.map(pedidoDeLaDeuda)]));
  return {
    movimientos: movimientos.items.map((m) => movimientoConTrabajo(m, trabajos)),
    deudas: deudas.map((d) => deudaConTrabajo(d, trabajos)),
    completo: movimientos.completo && cobrar.completo && pagar.completo,
  };
}

export type Datos = Awaited<ReturnType<typeof cargarMes>>;

/** Una parte opcional del archivo: si no se puede leer, el Excel sale sin ella y lo dice. */
async function opcional<T>(avisos: string[], nombre: string, leer: () => Promise<T>): Promise<T | null> {
  try {
    return await leer();
  } catch (e) {
    avisos.push(`Sin ${nombre}: ${e instanceof Error ? e.message : 'no se pudo leer.'}`);
    return null;
  }
}

/**
 * Lo mismo, para algo que vive en otro módulo: sin acceso no se pide, y con acceso «propios» se avisa que está recortado.
 * Si la empresa ni tiene ese módulo no se avisa de nada: una imprenta sin Compras no tiene nada que echar de menos.
 * `recortaPorPropios: false` para lo que el módulo entrega completo aunque el acceso sea «propios» (las facturas de Compras:
 * `listarFacturas` filtra solo por empresa); decir que está recortado sería falso.
 */
async function deModulo<T>(avisos: string[], yo: Yo, codigo: string, nombre: string, leer: () => Promise<T>, opciones: { recortaPorPropios?: boolean } = {}): Promise<T | null> {
  const acceso = accesoA(yo, codigo);
  if (!acceso) {
    if (motivoDeAcceso(yo, codigo) !== 'no_contratado') avisos.push(`Sin ${nombre}: no tienes acceso a ese módulo.`);
    return null;
  }
  if (acceso.alcance === 'propios' && opciones.recortaPorPropios !== false) avisos.push(`En ${nombre} solo está lo tuyo.`);
  return opcional(avisos, nombre, leer);
}

async function lista<T>(avisos: string[], nombre: string, pedir: (cursor?: string) => Promise<Pagina<T>>): Promise<T[]> {
  const r = await todas(pedir, PAGINAS_DE_TODO);
  if (!r.completo) avisos.push(`En ${nombre} no entró todo: hay demasiadas filas.`);
  return r.items;
}

async function leerDocumentos(ids: ReadonlySet<string>): Promise<Map<string, string>> {
  const tiene = (items: ClienteDto[]) => {
    const vistos = new Set(items.map((c) => c.id));
    return [...ids].every((id) => vistos.has(id));
  };
  const r = ids.size === 0 ? { items: [] } : await todas<ClienteDto>(async (c) => datosOError(await llamar('clientes_listar', { estado: 'todos', ...con(c) })), PAGINAS_DE_TODO, tiene);
  return new Map(r.items.filter((c) => ids.has(c.id)).map((c) => [c.id, documentoDe(c)]));
}

/**
 * La caja del primer y del último día. Una cuenta archivada solo sale en la caja de un día si ese día tuvo movimientos: la
 * que se movió a mitad de mes se pide aparte, para que ninguna fila quede fuera de «Caja y bancos».
 */
async function leerSaldos(rango: { desde: string; hasta: string }, movimientos: readonly MovimientoDto[]) {
  const [primero, ultimo] = await Promise.all([rango.desde, rango.hasta].map(async (dia) => datosOError(await verCajaDelDia(dia))));
  const vistas = new Set([...primero!.cuentas, ...ultimo!.cuentas].map((c) => c.cuentaId));
  const faltan = [...new Set(movimientos.map((m) => m.cuentaId))].filter((id) => !vistas.has(id));
  const sueltas = await Promise.all(faltan.map(async (cuentaId) => datosOError(await llamar('caja_del_dia', { fecha: rango.desde, cuentaId })).cuentas));
  return saldosDelMes({ ...primero!, cuentas: [...primero!.cuentas, ...sueltas.flat()] }, ultimo!, movimientos);
}

/** Cuántos meses atrás se miran los comprobantes: una compra se puede declarar hasta 12 meses después de emitida, y así se reconoce también la factura de Compras ya anotada. */
const MESES_PARA_COMPARAR = 12;

/** `soloDeclaracion`: lo que necesita el panel de la declaración; sin los saldos de las cuentas ni lo cobrado de cada venta. */
export async function cargarExtras(mes: string, datos: Datos, yo: Yo, soloDeclaracion = false): Promise<Extras> {
  const rango = rangoDelMes(mes);
  const avisos: string[] = [];
  if (accesoA(yo, 'registro')?.alcance === 'propios') avisos.push('En Finanzas solo está lo tuyo.');
  const fiscal = await opcional(avisos, 'los datos de tu empresa', async () => datosOError(await llamar('empresa_ver_configuracion', {})));
  const saldos = soloDeclaracion ? null : await opcional(avisos, 'los saldos de las cuentas', () => leerSaldos(rango, datos.movimientos));
  const todos = await deModulo(avisos, yo, 'ordenes', 'las ventas', () => lista<PedidoDeListaDto>(avisos, 'las ventas', async (c) => datosOError(await llamar('pedidos_listar', { estado: 'todos', ...con(c) }))));
  const pedidos = todos && ventasDelMes(todos, rango);
  const fechasDePedidos = todos && new Map(todos.map((p) => [p.id, p.fecha]));
  const cobros = pedidos && !soloDeclaracion
    ? await opcional(avisos, 'lo cobrado de cada venta', async () =>
      cobrosDePedidos(await lista<DeudaDto>(avisos, 'lo cobrado de cada venta', async (c) => datosOError(await listarDeudas({ tipo: 'por_cobrar', estado: 'todas', ...con(c) })))))
    : null;
  // También se piden las anuladas: un comprobante puede venir de una factura que después se anuló en Compras, y hay que avisarlo.
  const deCompras = await deModulo(avisos, yo, 'compras', 'las facturas de compra', () =>
    lista<FacturaDto>(avisos, 'las facturas de compra', async (c) => datosOError(await llamar('facturas_listar', { estado: 'todas', ...con(c) }))), { recortaPorPropios: false });
  const facturas = deCompras && facturasDelMes(deCompras, rango);
  const facturasAnuladas = deCompras && anuladasDe(deCompras);
  const comprobantes = await opcional(avisos, 'los comprobantes anotados', async () => {
    const r = datosOError(await llamar('comprobantes_listar', { desde: primerDiaMesesAntes(rango.desde, MESES_PARA_COMPARAR), incluirAnulados: true }));
    if (r.total > r.items.length) avisos.push('Hay más de 2,000 comprobantes anotados: los registros no están completos.');
    // El servidor los entrega del más reciente al más antiguo; los registros los quieren por fecha.
    return [...r.items].sort((a, b) => a.fechaEmision.localeCompare(b.fechaEmision) || a.serie.localeCompare(b.serie) || a.numero.localeCompare(b.numero, undefined, { numeric: true })) as ComprobanteDto[];
  });
  const ids = [...datos.movimientos.map((m) => m.contactoId), ...datos.deudas.map((d) => d.contactoId), ...(pedidos ?? []).map((p) => p.clienteId), ...(facturas ?? []).map((f) => f.proveedorId), ...(comprobantes ?? []).map((c) => c.contactoId)];
  const documentos = await opcional(avisos, 'los RUC y DNI', () => leerDocumentos(new Set(ids.filter((id): id is string => !!id))));
  return { ...SIN_EXTRAS, fiscal, documentos, saldos, pedidos, fechasDePedidos, cobros, facturas, facturasAnuladas, comprobantes, avisos };
}
