// Almacén: artículos con mínimos, carga inicial, stock bajo / en cero / sobrado, ajustes, traslados y conteos.
import { caso, intentar, listar, repetir, tramo, type Ctx } from './base.ts';

const fisicos = (c: Ctx) => c.productos.filter((p) => p.tipo === 'producto' && p.precioUnitarioMilesimas > 0);
const costoDe = (c: Ctx, productoId: string): number =>
  Math.max(100, Math.round((c.productos.find((p) => p.id === productoId)?.precioUnitarioMilesimas ?? 10_000) * 0.7));

/** `false` si la carga ya estaba hecha (mismo origen) o falló. */
async function cargaInicial(c: Ctx, articulos: any[]): Promise<boolean> {
  // Uno de cada diez queda sin carga: artículo activado que nunca tuvo existencias.
  const conStock = articulos.filter((_, i) => i % 10 !== 9);
  const r: any = await intentar(c, () =>
    c.s.herramienta('existencias_recibir', {
      origenTipo: 'demo',
      origenId: 'carga-inicial-ferreteria',
      motivo: 'Inventario inicial',
      lineas: conStock.map((a) => ({ articuloId: a.id, cantidadMilesimas: c.az.int(40, 400) * 1000, costoUnitarioMilesimas: costoDe(c, a.productoId) })),
    }),
  );
  if (!r || r.repetida) return false;
  articulos.filter((_, i) => i % 10 === 9).forEach((a) => caso(c, 'Stock: artículo sin ninguna existencia', a.nombre));
  return true;
}

async function variarStock(c: Ctx, articulos: any[]): Promise<void> {
  const cupos = [['normal', 4], ['bajo', 2], ['cero', 1], ['sobrante', 1], ['faltante', 1], ['sinCarga', 1]] as const;
  for (const [i, a] of articulos.entries()) {
    const tipo = tramo(i, cupos);
    if (i % 10 === 9) continue;
    const ajustar = (cantidad: number, motivo: string) => intentar(c, () => c.s.herramienta('existencia_ajustar', { articuloId: a.id, existenciaNuevaMilesimas: cantidad, motivo }));
    if (tipo === 'normal') await intentar(c, () => c.s.herramienta('existencia_mover', { articuloId: a.id, tipo: 'salida', cantidadMilesimas: c.az.int(2, 30) * 1000, motivo: 'Venta de mostrador' }));
    else if (tipo === 'bajo') await ajustar(c.az.int(1, 4) * 1000, 'Conteo: quedan pocas unidades'), caso(c, 'Stock: bajo el mínimo', a.nombre);
    else if (tipo === 'cero') await ajustar(0, 'Se agotó'), caso(c, 'Stock: agotado (en cero)', a.nombre);
    else if (tipo === 'sobrante') await ajustar(900_000, 'Conteo: sobrante'), caso(c, 'Stock: exceso de existencias', a.nombre);
    else if (tipo === 'faltante') await ajustar(12_500, 'Conteo: faltante y merma'), caso(c, 'Stock: ajuste por merma con decimales', a.nombre);
  }
}

async function traslados(c: Ctx, articulos: any[]): Promise<void> {
  const origen = c.sucursales.find((s) => s.esPrincipal) ?? c.sucursales[0];
  const destino = c.sucursales.find((s) => s.id !== origen?.id);
  if (!origen || !destino) return;
  const candidatos = articulos.filter((_, i) => tramo(i, [['si', 4], ['no', 6]] as const) === 'si' && i % 10 !== 9);
  await repetir(c, 'traslados entre sucursales', (await listar(c, 'transferencias_listar')).length, 10, async (i) => {
    const lineas = candidatos.slice(i * 3, i * 3 + 3).map((a) => ({ articuloId: a.id, cantidadMilesimas: c.az.int(1, 8) * 1000 }));
    const t = await c.s.herramienta('transferencia_crear', { origenSucursalId: origen.id, destinoSucursalId: destino.id, nota: 'Reposición de tienda', lineas });
    caso(c, 'Stock: traslado entre sucursales', `traslado ${t.numero}`);
  });
}

/** Tres inventarios físicos: uno cerrado con diferencias, uno anulado y uno que queda abierto a medio contar. */
async function conteos(c: Ctx, articulos: any[]): Promise<void> {
  if ((await listar(c, 'conteos_listar')).length > 0) return;
  for (const [n, final] of (['cerrado', 'anulado', 'abierto'] as const).entries()) {
    const grupo = articulos.filter((_, i) => i % 10 !== 9).slice(n * 8, n * 8 + 8);
    await intentar(c, async () => {
      const conteo = await c.s.herramienta('conteo_abrir', { nota: `Inventario de prueba (${final})`, articuloIds: grupo.map((a) => a.id) });
      const contados = final === 'abierto' ? grupo.slice(0, 4) : grupo;
      await c.s.herramienta('conteo_registrar', { id: conteo.id, lineas: contados.map((a, i) => ({ articuloId: a.id, contadaMilesimas: (i % 3) * 5_000 })) });
      if (final === 'cerrado') await c.s.herramienta('conteo_cerrar', { id: conteo.id });
      if (final === 'anulado') await c.s.herramienta('conteo_anular', { id: conteo.id, motivo: 'Se contó el pasillo equivocado' });
      caso(c, `Conteo físico ${final}`, `conteo ${conteo.numero}`);
    });
  }
}

export async function sembrarInventario(c: Ctx): Promise<void> {
  if (!c.modulos.has('insumos')) return;
  const previos = await listar(c, 'articulos_listar', { estado: 'todos' });
  const elegidos = fisicos(c).slice(0, 100);
  await repetir(c, 'artículos de almacén', previos.length, elegidos.length, (i) =>
    c.s.herramienta('articulo_activar', { productoId: elegidos[i].id, minimoMilesimas: c.az.int(5, 40) * 1000 }),
  );
  // Aunque ya haya artículos se sigue: una corrida cortada tiene que poder completarse. La carga no se repite (mismo
  // origen) y las variaciones solo se hacen cuando la carga es nueva.
  const articulos = await listar(c, 'articulos_listar');
  if (await cargaInicial(c, articulos)) await variarStock(c, articulos);
  await traslados(c, articulos);
  await conteos(c, articulos);
}
