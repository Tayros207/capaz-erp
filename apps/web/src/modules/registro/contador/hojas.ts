import { formatearSoles, type DeudaDto, type MovimientoDto } from '@capaz/shared';
import type { FilaDeHoja, Hoja } from '../../../shared/formato/xlsx/libro.ts';
import { formatearCantidad, milesimasATexto } from '../../../shared/formato/milesimas.ts';
import { notasDeHoja } from '../../../shared/formato/xlsx/notas.ts';
import { ETIQUETA_DE_MEDIO } from '../logica.ts';
import { detalleDeTrabajo } from '../logica-movimientos.ts';
import { resumirMes, type Parte } from './logica.ts';

// Las hojas del Excel del mes: resumen, movimientos, lo que se debe y las transferencias propias. Lógica pura.

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** `2026-11` → «Noviembre 2026». */
export const nombreDelMes = (mes: string): string => `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} ${mes.slice(0, 4)}`;

const porFecha = <T extends { fecha: string; codigo: string }>(l: readonly T[]): T[] => [...l].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo));

function productosDe(m: MovimientoDto): string[] {
  return m.lineas.map((l) => {
    const cuenta = `${formatearCantidad(l.cantidadMilesimas, l.unidad)} × S/ ${milesimasATexto(l.precioUnitarioMilesimas)}`;
    return `${l.descripcion} · ${cuenta}${m.lineas.length > 1 ? ` = ${formatearSoles(l.subtotalCentimos)}` : ''}`;
  });
}

/** De qué fue el movimiento: en un pago, el trabajo y su deuda; debajo, un renglón por producto. */
export function detalleDeMovimiento(m: MovimientoDto): string {
  const desc = m.descripcion?.trim() ?? '';
  let principal = desc;
  if (m.deudaId) {
    // La nota automática del abono y la del cobro importado ya van en el detalle del trabajo.
    const propia = desc === `Abono de ${m.deudaCodigo}` || /^Cobro:/.test(desc) ? '' : desc;
    principal = [detalleDeTrabajo(m), propia].filter(Boolean).join(' · ');
  }
  return [principal, ...productosDe(m)].filter(Boolean).join('\n');
}

function hojaDeMovimientos(movimientos: readonly MovimientoDto[], notas: string[]): Hoja {
  return {
    nombre: 'Movimientos',
    titulo: 'Dinero que entró y salió',
    notas,
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Código', tipo: 'texto', ancho: 15 }, { titulo: 'Cliente o proveedor', tipo: 'texto', ancho: 26 },
      { titulo: 'Detalle', tipo: 'texto', ancho: 50 }, { titulo: 'Categoría', tipo: 'texto', ancho: 18 }, { titulo: 'Cuenta', tipo: 'texto', ancho: 15 }, { titulo: 'Medio de pago', tipo: 'texto', ancho: 14 },
      { titulo: 'Ingreso', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Egreso', tipo: 'soles', ancho: 15, total: true },
    ],
    filas: porFecha(movimientos.filter((m) => m.transferenciaId === null)).map((m) => [
      m.fecha, m.codigo, m.contactoNombre ?? '', detalleDeMovimiento(m), m.categoriaNombre ?? 'Sin categoría', m.cuentaNombre, ETIQUETA_DE_MEDIO[m.medioDePago],
      m.tipo === 'ingreso' ? m.montoCentimos : null, m.tipo === 'egreso' ? m.montoCentimos : null,
    ]),
  };
}

function hojaDeDeudas(deudas: readonly DeudaDto[], tipo: DeudaDto['tipo'], notas: string[]): Hoja {
  const cobrar = tipo === 'por_cobrar';
  const lista = deudas.filter((d) => d.tipo === tipo);
  // Primero lo que vence antes; lo que no tiene vencimiento, al final.
  const orden = [...lista].sort((a, b) => (a.venceEn ?? '9999').localeCompare(b.venceEn ?? '9999') || a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo));
  return {
    nombre: cobrar ? 'Por cobrar' : 'Por pagar',
    titulo: cobrar ? 'Lo que te deben' : 'Lo que debes',
    notas,
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Código', tipo: 'texto', ancho: 15 }, { titulo: cobrar ? 'Cliente' : 'Proveedor', tipo: 'texto', ancho: 28 },
      { titulo: 'Concepto', tipo: 'texto', ancho: 50 }, { titulo: 'Vence', tipo: 'fecha', ancho: 12 }, { titulo: 'Situación', tipo: 'texto', ancho: 12 },
      { titulo: 'Total', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Pagado', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Falta', tipo: 'soles', ancho: 15, total: true },
    ],
    filas: orden.map((d) => [d.fecha, d.codigo, d.contactoNombre, d.concepto, d.venceEn, d.vencida ? 'Vencida' : d.venceEn ? 'Al día' : 'Sin fecha', d.totalCentimos, d.abonadoCentimos, d.saldoCentimos]),
  };
}

function hojaDeTransferencias(movimientos: readonly MovimientoDto[], notas: string[]): Hoja {
  return {
    nombre: 'Transferencias',
    titulo: 'Plata movida entre tus propias cuentas',
    notas: [...notas, 'No es ingreso ni gasto: no suma en el resumen.'],
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Código', tipo: 'texto', ancho: 15 }, { titulo: 'Cuenta', tipo: 'texto', ancho: 24 },
      { titulo: 'Detalle', tipo: 'texto', ancho: 46 }, { titulo: 'Entra', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Sale', tipo: 'soles', ancho: 15, total: true },
    ],
    filas: porFecha(movimientos).map((m) => [m.fecha, m.codigo, m.cuentaNombre, m.descripcion ?? '', m.tipo === 'ingreso' ? m.montoCentimos : null, m.tipo === 'egreso' ? m.montoCentimos : null]),
  };
}

function hojaDeResumen(movimientos: readonly MovimientoDto[], deudas: readonly DeudaDto[], notas: string[]): Hoja {
  const r = resumirMes(movimientos);
  const saldo = (tipo: DeudaDto['tipo']) => deudas.filter((d) => d.tipo === tipo).reduce((s, d) => s + d.saldoCentimos, 0);
  const partes = (titulo: string, lista: readonly Parte[]): FilaDeHoja[] => (lista.length > 0 ? [{ seccion: titulo }, ...lista.map((p) => [p.nombre, p.centimos])] : []);
  return {
    nombre: 'Resumen',
    titulo: 'Resumen del mes',
    notas,
    sinFiltro: true,
    columnas: [{ titulo: 'Concepto', tipo: 'texto', ancho: 48 }, { titulo: 'Monto', tipo: 'soles', ancho: 20 }],
    filas: [
      { seccion: 'El mes en cifras' }, ['Entró', r.ingresosCentimos], ['Salió', r.egresosCentimos], ['Quedó', r.resultadoCentimos],
      ...partes('De dónde entró', r.ingresos), ...partes('En qué se gastó', r.egresos), ...partes('Cómo te pagaron', r.medios),
      { seccion: 'Pendiente al día de la descarga' }, ['Te deben', saldo('por_cobrar')], ['Debes', saldo('por_pagar')],
    ],
  };
}

export type DatosDelMes = { empresa: string; mes: string; movimientos: readonly MovimientoDto[]; deudas: readonly DeudaDto[]; completo: boolean };

export function hojasDelMes({ empresa, mes, movimientos, deudas, completo }: DatosDelMes, ahora: Date = new Date()): Hoja[] {
  const aviso = completo ? '' : ' · ATENCIÓN: hay más de 2,000 filas y el archivo no está completo';
  const delMes = notasDeHoja(empresa, `${nombreDelMes(mes)}${aviso}`, ahora);
  const hoy = notasDeHoja(empresa, `Pendiente al día de la descarga${aviso}`, ahora);
  const transferencias = movimientos.filter((m) => m.transferenciaId !== null);
  return [
    hojaDeResumen(movimientos, deudas, delMes),
    hojaDeMovimientos(movimientos, delMes),
    hojaDeDeudas(deudas, 'por_cobrar', hoy),
    hojaDeDeudas(deudas, 'por_pagar', hoy),
    ...(transferencias.length > 0 ? [hojaDeTransferencias(transferencias, delMes)] : []),
  ];
}
