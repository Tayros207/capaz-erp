import { formatearSoles, type MovimientoDto } from '@capaz/shared';
import type { FilaDeHoja } from '../../../shared/formato/xlsx/libro.ts';
import { cortarMovimientos, parteDe, sumarMontos, type Corte } from './desglose.ts';
import { notaDeCuenta, type Extras } from './extras.ts';
import { pendientesDeCompletar } from './pendientes.ts';

// Las secciones del resumen que cruzan el dinero con lo demás: saldos, ventas, compras y lo que falta completar.

type Rango = { desde: string; hasta: string };

/** Un título y, debajo, cuántos, cuánto y qué parte del total es cada corte. Sin cortes, no sale. */
export function seccion(titulo: string, cortes: readonly Corte[], total: number): FilaDeHoja[] {
  if (cortes.length === 0) return [];
  return [{ seccion: titulo }, ...cortes.map((c) => [c.nombre, c.veces, c.centimos, parteDe(c.centimos, total)])];
}

/** Cada cuenta con lo que tenía al terminar; el saldo de entrada y lo raro van en el nombre para no sumarlos con todo. */
export function seccionDeSaldos(saldos: Extras['saldos'], movimientos: readonly MovimientoDto[]): FilaDeHoja[] {
  if (!saldos || saldos.length === 0) return [];
  const filas = saldos.map((c) => {
    const nombre = [c.nombre, `empezó con ${formatearSoles(c.inicialCentimos)}`, notaDeCuenta(c.cuentaId, movimientos, c)].filter(Boolean).join(' · ');
    return [nombre, movimientos.filter((m) => m.cuentaId === c.cuentaId).length, c.finalCentimos, null];
  });
  return [{ seccion: 'Tus cuentas al terminar el mes' }, ...filas, ['Total en tus cuentas', null, saldos.reduce((s, c) => s + c.finalCentimos, 0), null]];
}

type ConIgv = { igvCentimos: number; subtotalCentimos: number; totalCentimos: number };
const suma = <T,>(l: readonly T[], f: (x: T) => number) => l.reduce((s, x) => s + f(x), 0);

/** Lo vendido, con y sin IGV, y cuánto de eso ya se cobró. */
export function seccionDeVentas({ pedidos, cobros }: Extras): FilaDeHoja[] {
  if (!pedidos) return [];
  const total = suma(pedidos, (p) => p.totalCentimos);
  const con = pedidos.filter((p) => p.igvCentimos > 0);
  const sin = pedidos.filter((p) => p.igvCentimos === 0);
  const sinDeuda = cobros ? pedidos.filter((p) => !cobros.has(p.id)) : [];
  const cobrado = cobros ? [
    ['Ya cobrado de esas ventas (al día de la descarga)', null, suma(pedidos, (p) => cobros.get(p.id)?.abonadoCentimos ?? 0), parteDe(suma(pedidos, (p) => cobros.get(p.id)?.abonadoCentimos ?? 0), total)],
    ['Falta cobrar de esas ventas', null, suma(pedidos, (p) => cobros.get(p.id)?.saldoCentimos ?? 0), parteDe(suma(pedidos, (p) => cobros.get(p.id)?.saldoCentimos ?? 0), total)],
    ...(sinDeuda.length > 0 ? [['Sin deuda en Finanzas (no se sabe si se cobró)', sinDeuda.length, suma(sinDeuda, (p) => p.totalCentimos), parteDe(suma(sinDeuda, (p) => p.totalCentimos), total)]] : []),
  ] : [];
  return [
    { seccion: 'Ventas del mes (pedidos confirmados, no comprobantes)' },
    ['Total vendido', pedidos.length, total, null],
    ['Base sin IGV', null, suma(pedidos, (p) => p.subtotalCentimos), null],
    ['IGV', null, suma(pedidos, (p) => p.igvCentimos), null],
    ['Pedidos con IGV', con.length, suma(con, (p) => p.totalCentimos), parteDe(suma(con, (p) => p.totalCentimos), total)],
    ['Pedidos sin IGV', sin.length, suma(sin, (p) => p.totalCentimos), parteDe(suma(sin, (p) => p.totalCentimos), total)],
    ...cobrado,
  ];
}

export function seccionDeCompras({ facturas }: Extras): FilaDeHoja[] {
  if (!facturas) return [];
  const titulo = { seccion: 'Facturas de compra del mes (en soles)' };
  if (facturas.length === 0) return [titulo, ['Ninguna registrada en Compras', 0, null, null]];
  const enSoles = facturas.filter((f) => f.moneda === 'PEN');
  const otras = facturas.length - enSoles.length;
  const de = (f: (x: ConIgv) => number) => suma(enSoles, f);
  return [
    titulo, ['Total facturado', enSoles.length, de((x) => x.totalCentimos), null], ['Base sin IGV', null, de((x) => x.subtotalCentimos), null], ['IGV (crédito fiscal)', null, de((x) => x.igvCentimos), null],
    ...(otras > 0 ? [['En otra moneda (ver su hoja)', otras, null, null]] : []),
  ];
}

/** Lo que entró, según de cuándo es la venta que se cobró: la diferencia entre lo vendido y lo cobrado del mes. */
export function seccionDeCobrosPorVenta(entran: readonly MovimientoDto[], { fechasDePedidos }: Extras, rango: Rango): FilaDeHoja[] {
  if (!fechasDePedidos) return [];
  const deCuando = (m: MovimientoDto): string => {
    if (!m.deudaPedidoId) return m.deudaId ? 'Cobros de otras deudas (sin pedido)' : 'Ingresos sin deuda (al contado u otros)';
    const fecha = fechasDePedidos.get(m.deudaPedidoId);
    if (fecha === undefined) return 'Cobros de pedidos que no puedes ver';
    if (fecha < rango.desde) return 'Cobros de ventas de meses anteriores';
    return fecha > rango.hasta ? 'Adelantos de ventas de meses siguientes' : 'Cobros de ventas de este mes';
  };
  return seccion('Lo que entró, según de cuándo es la venta', cortarMovimientos(entran, deCuando), sumarMontos(entran));
}

/** Lo que conviene completar en Capaz antes de entregar el archivo. Sin nada que completar, no sale. */
export function seccionDePendientes(movimientos: readonly MovimientoDto[], extras: Extras): FilaDeHoja[] {
  const lista = pendientesDeCompletar(movimientos, extras);
  if (lista.length === 0) return [];
  return [{ seccion: 'Conviene completar antes de entregar (% de ese tipo)' }, ...lista.map((p) => [p.texto, p.veces, p.centimos, p.parte])];
}
