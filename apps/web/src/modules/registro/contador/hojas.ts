import type { DeudaDto, MovimientoDto } from '@capaz/shared';
import type { Hoja } from '../../../shared/formato/xlsx/libro.ts';
import { notasDeHoja } from '../../../shared/formato/xlsx/notas.ts';
import { diaEnZona, ETIQUETA_DE_MEDIO } from '../logica.ts';
import { detalleDeMovimiento } from './detalle.ts';
import { SIN_EXTRAS, type Extras } from './extras.ts';
import { hojaDeCaja } from './hoja-de-caja.ts';
import { hojasFiscales } from './hojas-fiscales.ts';
import { hojaDeCuentas, hojaDeDias, hojaDeContactos } from './hojas-de-desglose.ts';
import { hojaDeResumen } from './hoja-de-resumen.ts';
import { diasDeAtraso } from './desglose.ts';
import { armarDeclaracion, hojasDeDeclaracion, type Declaracion, type OpcionesDeDeclaracion } from './declaracion/hojas-de-declaracion.ts';
import { rangoDelMes } from './logica.ts';

// Las hojas del Excel del mes: resumen, movimientos, desgloses, lo que se debe y las transferencias propias. Lógica pura.

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** `2026-11` → «Noviembre 2026». */
export const nombreDelMes = (mes: string): string => `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} ${mes.slice(0, 4)}`;

const porFecha = <T extends { fecha: string; codigo: string }>(l: readonly T[]): T[] => [...l].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo));

function hojaDeMovimientos(movimientos: readonly MovimientoDto[], documentos: Extras['documentos'], notas: string[]): Hoja {
  return {
    nombre: 'Movimientos',
    titulo: 'Dinero que entró y salió',
    notas,
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Código', tipo: 'texto', ancho: 15 }, { titulo: 'Cliente o proveedor', tipo: 'texto', ancho: 26 }, { titulo: 'RUC / DNI', tipo: 'texto', ancho: 17 },
      { titulo: 'Detalle', tipo: 'texto', ancho: 50 }, { titulo: 'Categoría', tipo: 'texto', ancho: 18 }, { titulo: 'Cuenta', tipo: 'texto', ancho: 15 }, { titulo: 'Medio de pago', tipo: 'texto', ancho: 14 },
      { titulo: 'Ingreso', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Egreso', tipo: 'soles', ancho: 15, total: true },
    ],
    filas: porFecha(movimientos.filter((m) => m.transferenciaId === null)).map((m) => [
      m.fecha, m.codigo, m.contactoNombre ?? '', documentos?.get(m.contactoId ?? '') ?? '', detalleDeMovimiento(m), m.categoriaNombre ?? 'Sin categoría', m.cuentaNombre, ETIQUETA_DE_MEDIO[m.medioDePago],
      m.tipo === 'ingreso' ? m.montoCentimos : null, m.tipo === 'egreso' ? m.montoCentimos : null,
    ]),
  };
}

function hojaDeDeudas(deudas: readonly DeudaDto[], tipo: DeudaDto['tipo'], documentos: Extras['documentos'], notas: string[], hoy: string): Hoja {
  const cobrar = tipo === 'por_cobrar';
  const lista = deudas.filter((d) => d.tipo === tipo);
  // Primero lo que vence antes; lo que no tiene vencimiento, al final.
  const orden = [...lista].sort((a, b) => (a.venceEn ?? '9999').localeCompare(b.venceEn ?? '9999') || a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo));
  return {
    nombre: cobrar ? 'Por cobrar' : 'Por pagar',
    titulo: cobrar ? 'Lo que te deben' : 'Lo que debes',
    notas,
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Código', tipo: 'texto', ancho: 15 }, { titulo: cobrar ? 'Cliente' : 'Proveedor', tipo: 'texto', ancho: 28 }, { titulo: 'RUC / DNI', tipo: 'texto', ancho: 17 },
      { titulo: 'Concepto', tipo: 'texto', ancho: 50 }, { titulo: 'Vence', tipo: 'fecha', ancho: 12 }, { titulo: 'Situación', tipo: 'texto', ancho: 12 }, { titulo: 'Días de atraso', tipo: 'entero', ancho: 16 },
      { titulo: 'Total', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Pagado', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Falta', tipo: 'soles', ancho: 15, total: true },
    ],
    filas: orden.map((d) => [d.fecha, d.codigo, d.contactoNombre, documentos?.get(d.contactoId) ?? '', d.concepto, d.venceEn, d.vencida ? 'Vencida' : d.venceEn ? 'Al día' : 'Sin fecha', diasDeAtraso(d, hoy), d.totalCentimos, d.abonadoCentimos, d.saldoCentimos]),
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

export type DatosDelMes = { empresa: string; mes: string; movimientos: readonly MovimientoDto[]; deudas: readonly DeudaDto[]; completo: boolean; extras?: Extras; declaracion?: OpcionesDeDeclaracion };

const DECLARACION_POR_DEFECTO: OpcionesDeDeclaracion = { regimen: 'rmt', saldoAFavorCentimos: 0 };

/** De quién es el archivo: la razón social y el RUC si están anotados en Ajustes. */
const duenoDelArchivo = (empresa: string, fiscal: Extras['fiscal']): string => [fiscal?.razonSocial?.trim() || empresa, fiscal?.ruc ? `RUC ${fiscal.ruc}` : ''].filter(Boolean).join(' · ');

/** El borrador de declaración del mes; `null` si no se pudieron leer los comprobantes. */
export function declaracionDelMes({ mes, movimientos, extras = SIN_EXTRAS, declaracion = DECLARACION_POR_DEFECTO }: Pick<DatosDelMes, 'mes' | 'movimientos' | 'extras' | 'declaracion'>): Declaracion | null {
  if (!extras.comprobantes) return null;
  return armarDeclaracion({ mes, rango: rangoDelMes(mes), comprobantes: extras.comprobantes, facturas: extras.facturas, facturasAnuladas: extras.facturasAnuladas, pedidos: extras.pedidos, movimientos: movimientos.filter((m) => m.transferenciaId === null), documentos: extras.documentos, fiscal: extras.fiscal, opciones: declaracion });
}

export function hojasDelMes({ empresa, mes, movimientos, deudas, completo, extras = SIN_EXTRAS, declaracion = DECLARACION_POR_DEFECTO }: DatosDelMes, ahora: Date = new Date()): Hoja[] {
  const aviso = completo ? '' : ' · ATENCIÓN: hay más de 2,000 filas y el archivo no está completo';
  const dueno = duenoDelArchivo(empresa, extras.fiscal);
  const delMes = notasDeHoja(dueno, `${nombreDelMes(mes)}${aviso}`, ahora);
  const hoy = notasDeHoja(dueno, `Pendiente al día de la descarga${aviso}`, ahora);
  const transferencias = movimientos.filter((m) => m.transferenciaId !== null);
  const dia = diaEnZona(ahora);
  const mixtas = [...delMes, 'Lo pendiente es al día de la descarga.'];
  const { documentos } = extras;
  const borrador = declaracionDelMes({ mes, movimientos, extras, declaracion });
  return [
    hojaDeResumen({ movimientos, deudas, extras, notas: [...delMes, ...extras.avisos], hoy: dia, rango: rangoDelMes(mes) }),
    hojaDeMovimientos(movimientos, documentos, delMes),
    ...hojaDeCaja(movimientos, extras, completo, delMes),
    ...hojasFiscales(extras, delMes),
    ...(borrador ? hojasDeDeclaracion(borrador, delMes) : []),
    hojaDeDias(movimientos, delMes),
    ...hojaDeContactos(movimientos, deudas, 'por_cobrar', documentos, mixtas),
    ...hojaDeContactos(movimientos, deudas, 'por_pagar', documentos, mixtas),
    hojaDeCuentas(movimientos, extras.saldos, delMes),
    hojaDeDeudas(deudas, 'por_cobrar', documentos, hoy, dia),
    hojaDeDeudas(deudas, 'por_pagar', documentos, hoy, dia),
    ...(transferencias.length > 0 ? [hojaDeTransferencias(transferencias, delMes)] : []),
  ];
}
