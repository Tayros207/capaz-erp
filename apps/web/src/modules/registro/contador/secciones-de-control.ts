import type { MovimientoDto } from '@capaz/shared';
import type { FilaDeHoja } from '../../../shared/formato/xlsx/libro.ts';
import { parteDe, sumarMontos } from './desglose.ts';
import type { Extras } from './extras.ts';

// Las secciones del resumen que salen de fuera del dinero del mes: saldos, ventas, compras y lo que falta completar.

export function seccionDeSaldos(saldos: Extras['saldos']): FilaDeHoja[] {
  if (!saldos || saldos.length === 0) return [];
  const inicial = saldos.reduce((s, c) => s + c.inicialCentimos, 0);
  const final = saldos.reduce((s, c) => s + c.finalCentimos, 0);
  return [{ seccion: 'Tus cuentas' }, ['Tenías al empezar el mes', null, inicial, null], ['Tenías al terminar el mes', null, final, null], ['Diferencia', null, final - inicial, null]];
}

type ConIgv = { subtotalCentimos: number; igvCentimos: number; totalCentimos: number };

function conIgv(titulo: string, nombre: string, lista: readonly ConIgv[], extra: FilaDeHoja[] = []): FilaDeHoja[] {
  const suma = (f: (x: ConIgv) => number) => lista.reduce((s, x) => s + f(x), 0);
  return [{ seccion: titulo }, [nombre, lista.length, suma((x) => x.totalCentimos), null], ['De eso, sin IGV', null, suma((x) => x.subtotalCentimos), null], ['De eso, IGV', null, suma((x) => x.igvCentimos), null], ...extra];
}

export function seccionDeVentasYCompras({ pedidos, facturas }: Extras): FilaDeHoja[] {
  const enSoles = facturas?.filter((f) => f.moneda === 'PEN') ?? [];
  const otras = (facturas?.length ?? 0) - enSoles.length;
  return [
    ...(pedidos ? conIgv('Ventas del mes (pedidos confirmados, no comprobantes)', 'Total vendido', pedidos) : []),
    ...(facturas ? conIgv('Facturas de compra del mes (en soles)', 'Total facturado', enSoles, otras > 0 ? [['En otra moneda (ver su hoja)', otras, null, null]] : []) : []),
  ];
}

/** Lo que conviene completar en Capaz antes de entregar el archivo. Sin nada que completar, no sale. */
export function seccionDePendientesDeCompletar(movimientos: readonly MovimientoDto[], { documentos }: Extras): FilaDeHoja[] {
  const entran = movimientos.filter((m) => m.tipo === 'ingreso');
  const salen = movimientos.filter((m) => m.tipo === 'egreso');
  const fila = (nombre: string, lista: readonly MovimientoDto[], de: readonly MovimientoDto[]): FilaDeHoja[] =>
    lista.length > 0 ? [[nombre, lista.length, sumarMontos(lista), parteDe(sumarMontos(lista), sumarMontos(de))]] : [];
  const sinDocumento = (l: readonly MovimientoDto[]) => (documentos ? l.filter((m) => m.contactoId && !documentos.get(m.contactoId)) : []);
  const filas = [
    ...fila('Ingresos sin cliente anotado', entran.filter((m) => !m.contactoId), entran),
    ...fila('Ingresos de clientes sin RUC ni DNI', sinDocumento(entran), entran),
    ...fila('Ingresos con medio de pago «Otro»', entran.filter((m) => m.medioDePago === 'otro'), entran),
    ...fila('Ingresos sin categoría', entran.filter((m) => !m.categoriaId), entran),
    ...fila('Egresos sin proveedor anotado', salen.filter((m) => !m.contactoId), salen),
    ...fila('Egresos de proveedores sin RUC ni DNI', sinDocumento(salen), salen),
    ...fila('Egresos con medio de pago «Otro»', salen.filter((m) => m.medioDePago === 'otro'), salen),
    ...fila('Egresos sin categoría', salen.filter((m) => !m.categoriaId), salen),
  ];
  return filas.length > 0 ? [{ seccion: 'Conviene completar antes de entregar (% de ese tipo)' }, ...filas] : [];
}
