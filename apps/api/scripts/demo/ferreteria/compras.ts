// Abastecimiento: solicitudes, 100 órdenes de compra en todos los estados, recepciones y facturas de proveedor.
import { caso, en, hace, hoy, intentar, listar, repetir, resolverBandeja, tramo, type Ctx } from './base.ts';

const CUPOS = [['borrador', 10], ['en_camino', 12], ['atrasada', 10], ['recibida', 45], ['parcial', 13], ['anulada_borrador', 5], ['anulada_enviada', 5]] as const;

function lineas(c: Ctx) {
  const comprables = c.productos.filter((p) => p.tipo === 'producto' && p.precioUnitarioMilesimas > 0);
  return c.az.mezclar(comprables).slice(0, c.az.int(1, 5)).map((p) => ({
    productoId: p.id as string,
    cantidadMilesimas: c.az.int(10, 200) * 1000,
    costoUnitarioMilesimas: Math.max(100, Math.round(p.precioUnitarioMilesimas * (0.55 + c.az.next() * 0.2))),
  }));
}

async function recibir(c: Ctx, compra: any, fecha: string, parcial: boolean): Promise<void> {
  const ver = await c.s.herramienta('compra_ver', { id: compra.id });
  await c.s.herramienta('compra_recibir', {
    id: compra.id,
    fecha,
    nota: parcial ? 'Llegó incompleto; el resto queda pendiente' : 'Recepción conforme',
    lineas: ver.detalle.map((l: any) => ({ ordenLineaId: l.id, cantidadMilesimas: parcial ? Math.max(1, Math.floor(l.cantidadMilesimas / 2)) : l.cantidadMilesimas })),
  });
}

async function unaCompra(c: Ctx, i: number): Promise<void> {
  const tipo = tramo(i, CUPOS);
  const dias = tipo === 'en_camino' ? c.az.int(1, 5) : c.az.int(12, 140);
  const compra = await c.s.herramienta('compra_crear', {
    proveedorId: c.az.pick(c.proveedores).id,
    fecha: hace(dias),
    entregaEl: tipo === 'en_camino' ? en(c.az.int(2, 10)) : hace(dias - c.az.int(3, 9)),
    sucursalId: c.sucursales[i % c.sucursales.length]?.id ?? null,
    lineas: lineas(c),
    notas: i % 9 === 0 ? 'Pedir guía y factura con el camión' : null,
  });
  if (tipo === 'borrador') return caso(c, 'Compra en borrador', compra.codigo);
  if (tipo === 'anulada_borrador') {
    await c.s.herramienta('compra_cancelar', { id: compra.id, motivo: 'Se digitó dos veces' });
    return caso(c, 'Compra anulada antes de enviarse', compra.codigo);
  }
  const enviada = await c.s.herramienta('compra_enviar', { id: compra.id });
  const codigo = enviada.codigo ?? compra.codigo;
  if (tipo === 'en_camino') return caso(c, 'Compra enviada, en plazo', codigo);
  if (tipo === 'atrasada') return caso(c, 'Compra enviada y ATRASADA', codigo);
  if (tipo === 'anulada_enviada') {
    await c.s.herramienta('compra_cancelar', { id: compra.id, motivo: 'El proveedor no tenía stock' });
    return caso(c, 'Compra anulada ya enviada', codigo);
  }
  await recibir(c, compra, hace(dias - c.az.int(1, 8)), tipo === 'parcial');
  caso(c, tipo === 'parcial' ? 'Compra recibida parcial' : 'Compra recibida completa', codigo);
}

/** Facturas de proveedor contra las órdenes recibidas: cuadran, difieren, en dólares, sin orden y anuladas. */
async function facturas(c: Ctx): Promise<void> {
  if ((await listar(c, 'facturas_listar', { estado: 'todas' })).length > 0) return;
  const recibidas = await listar(c, 'compras_listar', { estado: 'recibida' });
  const cupos = [['coincide', 6], ['difiere', 2], ['dolares', 1], ['sin_orden', 2], ['anulada', 1]] as const;
  await repetir(c, 'facturas de proveedor', 0, Math.min(40, recibidas.length), async (i) => {
    const o = recibidas[i];
    const tipo = tramo(i, cupos);
    const igv = Math.round((o.totalCentimos * 18) / 118);
    const factura = await c.s.herramienta('factura_registrar', {
      proveedorId: o.proveedorId,
      ...(tipo === 'sin_orden' ? {} : { ordenId: o.id }),
      serie: 'F001',
      numero: String(5000 + i),
      fecha: hace(c.az.int(1, 30)),
      venceEl: tipo === 'coincide' && i % 2 ? en(c.az.int(3, 30)) : hoy(),
      moneda: tipo === 'dolares' ? 'USD' : 'PEN',
      subtotalCentimos: o.totalCentimos - igv + (tipo === 'difiere' ? 3_500 : 0),
      igvCentimos: igv,
    });
    if (tipo === 'anulada') await c.s.herramienta('factura_anular', { id: factura.id, motivo: 'El proveedor la emitió con otro RUC' });
    caso(c, `Factura de proveedor: ${tipo.replace('_', ' ')}`, factura.comprobante);
  });
}

/** Pedidos internos de compra: uno de cada estado posible, repetidos hasta 20. */
async function solicitudes(c: Ctx): Promise<void> {
  const hay = await listar(c, 'solicitudes_listar', { estado: 'todas' });
  const estados = ['borrador', 'pendiente', 'aprobada', 'rechazada', 'convertida', 'anulada'] as const;
  await repetir(c, 'solicitudes de compra', hay.length, 20, async (i) => {
    const estado = estados[i % estados.length]!;
    const s = await c.s.herramienta('solicitud_crear', {
      area: c.az.pick(['Tienda', 'Almacén', 'Reparto']),
      motivo: 'Reposición de stock',
      necesariaEl: en(c.az.int(2, 20)),
      lineas: lineas(c).map((l) => ({ productoId: l.productoId, cantidadMilesimas: l.cantidadMilesimas })),
    });
    const enviada = estado === 'borrador' ? null : await c.s.herramienta('solicitud_enviar', { id: s.id });
    if (estado === 'aprobada' || estado === 'convertida') await c.s.herramienta('solicitud_resolver', { id: s.id, decision: 'aprobar' });
    if (estado === 'rechazada') await c.s.herramienta('solicitud_resolver', { id: s.id, decision: 'rechazar', motivo: 'Todavía hay stock en el otro local' });
    if (estado === 'convertida') await c.s.herramienta('solicitud_convertir', { id: s.id, proveedorId: c.az.pick(c.proveedores).id });
    if (estado === 'anulada') await c.s.herramienta('solicitud_anular', { id: s.id, motivo: 'Se pidió por teléfono' });
    caso(c, `Solicitud de compra ${estado}`, enviada?.codigo ?? 'aún sin número');
  });
}

export async function sembrarCompras(c: Ctx): Promise<void> {
  if (!c.modulos.has('compras') || c.proveedores.length === 0) return;
  const hay = await listar(c, 'compras_listar', { estado: 'todas' });
  await repetir(c, 'órdenes de compra', hay.length, 100, (i) => unaCompra(c, i));
  await intentar(c, () => facturas(c));
  await solicitudes(c);
  // La cascada de cada recepción: entrada al almacén y deuda por pagar, propuestas en la bandeja.
  if (c.modulos.has('insumos')) await resolverBandeja(c, 'existencias_recibir', { pendientes: 5, descartados: 2 });
}
