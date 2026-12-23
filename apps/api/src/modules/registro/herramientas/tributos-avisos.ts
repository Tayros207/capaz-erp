import {
  acumularAnio, completitudDelMes, daCreditoFiscal, elGastoCambiaLaRenta, ORIGEN_COMPROBANTE, rangoDelMes, resumirBoletas, sumarDias,
  type PedidoDelPeriodo, type TarjetaDePendiente,
} from '@capaz/shared';
import type { RegistroDeDocumentosDeCompra } from '../../../core/documentos-de-compra/registro-de-documentos.js';
import type { ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { RegistroDePedidosDelPeriodo } from '../../../core/pedidos-del-periodo/registro-de-pedidos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { DIAS_DE_AVISO_DE_EFECTIVO, mesAnterior, tarjetasDeTributos, type ComprasPorVencer, type DeudaConDetraccion } from '../domain/tributos-pendientes.js';
import { datosFiscalesDeLaEmpresa, leerPoliticaFiscal } from '../repositories/politica-fiscal.repository.js';
import { comprasPagadasEnEfectivo, deudasConDetraccion } from '../repositories/tributos-pendientes.repository.js';
import { propietarioDe } from './comun.js';
import { comprasDelAnio, leerLibros, type Libros } from './libros.js';

// Lo que «Mi día» avisa de tributos: lee y deja que el dominio arme las tarjetas.

export type FuentesDeAvisos = { documentos: RegistroDeDocumentosDeCompra; pedidos: RegistroDePedidosDelPeriodo };

const sumarMeses = (mes: string, n: number): string => {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
};

/** Facturas de Compras sin comprobante cuyo último mes para declararlas es este o el próximo. */
function comprasPorVencer(libros: Libros, mes: string, plazo: number): ComprasPorVencer[] {
  return [mes, sumarMeses(mes, 1)].map((mesLimite) => {
    const filas = libros.comprasDe(sumarMeses(mesLimite, -plazo)).filter((f) => f.fuente === 'compras' && f.suma && f.igvCentimos > 0 && daCreditoFiscal(f.tipo));
    return { mesLimite, cantidad: filas.length, igvCentimos: filas.reduce((s, f) => s + f.igvCentimos, 0) };
  });
}

/** La detracción es de las facturas: la deuda que nació de una boleta anotada en Comprobantes no se avisa. */
const deFactura = (deudas: Awaited<ReturnType<typeof deudasConDetraccion>>, libros: Libros): DeudaConDetraccion[] => {
  const otras = new Set(libros.comprobantes.filter((c) => c.sentido === 'compra' && c.tipo !== '01').map((c) => c.primeroId));
  return deudas.filter((x) => !(x.origenTipo === ORIGEN_COMPROBANTE && x.origenId && otras.has(x.origenId))).map(({ origenTipo: _t, origenId: _i, ...x }) => x);
};

/**
 * Solo para quien ve toda la empresa y sus reportes, y solo si la empresa anota comprobantes o guardó su política fiscal: a quien no usa
 * esta parte de Capaz no se le llena «Mi día» de avisos de impuestos.
 */
export async function avisosDeTributos(tx: Transaccion, ctx: ContextoDeHerramienta, f: FuentesDeAvisos, hoy: string): Promise<TarjetaDePendiente[]> {
  if (propietarioDe(ctx) !== null || !ctx.permisos.includes('registro:reportes')) return [];
  const politica = await leerPoliticaFiscal(tx, ctx);
  const anio = Number(hoy.slice(0, 4));
  const libros = await leerLibros(tx, ctx, f.documentos, anio);
  if (!politica.personalizada && libros.comprobantes.length === 0) return [];
  const mes = hoy.slice(0, 7);
  const anterior = mesAnterior(mes);
  const { pedidos } = await f.pedidos.leer(tx, ctx, { desde: `${anterior}-01`, hasta: rangoDelMes(mes).hasta });
  const delMes = (m: string) => pedidos && pedidos.filter((p: PedidoDelPeriodo) => p.fecha.startsWith(m));
  const completitud = (m: string) => completitudDelMes({ ventas: libros.ventasDe(m), compras: [], comprobantes: libros.comprobantes, pedidos: delMes(m) });
  return tarjetasDeTributos({
    hoy,
    ruc: (await datosFiscalesDeLaEmpresa(tx)).ruc,
    regimen: politica.regimen,
    anterior: completitud(anterior),
    actual: completitud(mes),
    acumulado: acumularAnio({ anio, hasta: mes, regimen: politica.regimen, ventasDe: libros.ventasDe, comprasDe: libros.comprasDe }),
    boletas: elGastoCambiaLaRenta(politica.regimen) ? resumirBoletas(comprasDelAnio(libros, anio), anio) : null,
    comprasPorVencer: politica.regimen === 'nrus' ? [] : comprasPorVencer(libros, mes, politica.mesesParaUsarCredito),
    pagosEnEfectivo: await comprasPagadasEnEfectivo(tx, ctx, sumarDias(hoy, -DIAS_DE_AVISO_DE_EFECTIVO), hoy),
    detracciones: deFactura(await deudasConDetraccion(tx, ctx), libros),
  });
}
