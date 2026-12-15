// 100 pedidos en cada estado (atrasados, sin IGV, corregidos, cancelados) y sus guías de remisión.
import { caso, en, hace, intentar, listar, repetir, tramo, type Ctx } from './base.ts';

const CUPOS = [['borrador', 10], ['a_tiempo', 12], ['atrasado', 10], ['en_proceso', 12], ['listo', 14], ['entregado', 30], ['anulado_borrador', 4], ['anulado', 4], ['corregido', 4]] as const;
type Tipo = (typeof CUPOS)[number][0];

const AVANCE: Partial<Record<Tipo, string[]>> = { en_proceso: ['en_proceso'], listo: ['en_proceso', 'listo'], entregado: ['en_proceso', 'listo', 'entregado'] };

function lineasDePedido(c: Ctx, i: number) {
  const vendibles = c.productos.filter((p) => p.precioUnitarioMilesimas > 0);
  const n = i % 17 === 0 ? 15 : c.az.int(1, 5);
  const lineas: Record<string, unknown>[] = c.az.mezclar(vendibles).slice(0, n).map((p) => ({ productoId: p.id, cantidadMilesimas: c.az.int(1, 40) * 1000 }));
  if (i % 8 === 0) lineas.push({ descripcion: 'Corte a medida (sin código en el catálogo)', cantidadMilesimas: 2500, precioUnitarioMilesimas: 12_500 });
  return lineas;
}

async function corregir(c: Ctx, id: string): Promise<void> {
  const p = await c.s.herramienta('pedido_ver', { id });
  const lineas = p.detalle.map((l: any, k: number) => ({
    id: l.id,
    descripcion: l.descripcion,
    unidad: l.unidad,
    productoId: l.productoId,
    afectoIgv: l.afectoIgv,
    precioUnitarioMilesimas: l.precioUnitarioMilesimas,
    cantidadMilesimas: k === 0 ? l.cantidadMilesimas + 5000 : l.cantidadMilesimas,
  }));
  await c.s.herramienta('pedido_corregir', { id, versionEsperada: p.version, motivoCodigo: 'cantidad', motivoTexto: 'El cliente pidió 5 más', lineas });
}

async function unPedido(c: Ctx, i: number): Promise<void> {
  const tipo = tramo(i, CUPOS);
  const enCurso = tipo === 'a_tiempo' || tipo === 'borrador' || tipo === 'en_proceso';
  const dias = enCurso ? c.az.int(0, 8) : c.az.int(10, 130);
  const pedido = await c.s.herramienta('pedido_crear', {
    clienteId: c.az.pick(c.clientes).id,
    fecha: hace(dias),
    entregaEl: tipo === 'atrasado' ? hace(c.az.int(1, dias - 2)) : enCurso ? en(c.az.int(1, 15)) : hace(dias - c.az.int(1, 8)),
    sucursalId: c.sucursales[i % c.sucursales.length]?.id ?? null,
    conIgv: i % 12 !== 0,
    lineas: lineasDePedido(c, i),
    notas: i % 6 === 0 ? 'Llevar a obra antes de las 8 a. m.' : null,
  });
  const id = pedido.id;
  if (tipo === 'borrador') return caso(c, 'Pedido en borrador', 'aún sin número');
  if (tipo === 'anulado_borrador') {
    await c.s.herramienta('pedido_cancelar', { id, motivo: 'Se duplicó el pedido' });
    return caso(c, 'Pedido cancelado en borrador', 'sin número');
  }
  const confirmado = await c.s.herramienta('pedido_confirmar', { id });
  const codigo = confirmado.codigo;
  if (tipo === 'anulado') await c.s.herramienta('pedido_cancelar', { id, motivo: 'El cliente desistió' });
  if (tipo === 'corregido') await corregir(c, id);
  for (const estado of AVANCE[tipo] ?? []) await c.s.herramienta('pedido_cambiar_estado', { id, estado });
  if (i % 9 === 0 && tipo !== 'anulado') await c.s.herramienta('pedido_anotar', { id, nota: 'El cliente llamó para confirmar la hora de entrega.' });
  caso(c, `Pedido ${tipo.replace('_', ' ')}`, codigo);
}

export async function sembrarPedidos(c: Ctx): Promise<void> {
  if (!c.modulos.has('ordenes') || c.clientes.length === 0) return;
  const hay = await listar(c, 'pedidos_listar', { estado: 'todos' });
  // Los que ya entraron desde cotizaciones no cuentan: se quieren 100 pedidos directos, con todos los casos.
  const directos = hay.filter((p: any) => p.origenTipo === null).length;
  await repetir(c, 'pedidos', directos, 100, (i) => unPedido(c, i));
}

async function emitirGuia(c: Ctx, clienteId: string, pedidoIds: string[], i: number): Promise<any> {
  const completos = [];
  for (const id of pedidoIds) completos.push(await c.s.herramienta('pedido_ver', { id }));
  const lineas: Record<string, unknown>[] = completos.flatMap((p) => p.detalle.map((l: any) => ({ tipo: 'pedido', pedidoLineaId: l.id, cantidadMilesimas: l.cantidadMilesimas })));
  if (i % 5 === 0) lineas.push({ tipo: 'libre', descripcion: 'Parihuela de madera (se devuelve)', cantidadMilesimas: 1000 });
  const publico = i % 4 === 0;
  return c.s.herramienta('guia_emitir', {
    clienteId,
    fechaTraslado: hace(c.az.int(0, 5)),
    puntoPartida: 'Av. Huaylas 640, Chorrillos',
    puntoLlegada: 'Obra del cliente, Lima',
    motivo: 'venta',
    modalidad: publico ? 'publico' : 'privado',
    transportista: publico ? 'Transportes de Carga Pesada S.A.C.' : null,
    conductor: publico ? null : 'Walter Condori',
    placa: publico ? null : 'ABC-123',
    lineas,
  });
}

/** Guías de los pedidos listos o entregados: normales, con línea libre, con dos pedidos y anuladas. */
export async function sembrarGuias(c: Ctx): Promise<void> {
  if (!c.modulos.has('ordenes') || (await listar(c, 'guias_listar')).length > 0) return;
  const candidatos = [...(await listar(c, 'pedidos_listar', { estado: 'listo' })), ...(await listar(c, 'pedidos_listar', { estado: 'entregado' }))];
  const porCliente = new Map<string, any[]>();
  for (const p of candidatos) porCliente.set(p.clienteId, [...(porCliente.get(p.clienteId) ?? []), p]);
  const grupos = [...porCliente.values()].slice(0, 24);
  await repetir(c, 'guías de remisión', 0, grupos.length, async (i) => {
    const grupo = grupos[i]!.slice(0, 2);
    const guia = await emitirGuia(c, grupo[0].clienteId, grupo.map((p) => p.id), i);
    caso(c, grupo.length > 1 ? 'Guía que junta dos pedidos' : 'Guía de remisión emitida', guia.codigo ?? '');
    if (i % 8 === 7) await intentar(c, () => c.s.herramienta('guia_anular', { id: guia.id, motivo: 'Cambió la fecha de traslado' })), caso(c, 'Guía anulada', guia.codigo ?? '');
  });
}
