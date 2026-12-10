import type { MovimientoDto } from '@capaz/shared';
import type { FilaDeHoja, Hoja } from '../../../shared/formato/xlsx/libro.ts';
import { detalleDeMovimiento } from './detalle.ts';
import { notaDeCuenta, type Extras, type SaldoDeCuenta } from './extras.ts';

// El libro de caja y bancos: cada cuenta con su saldo al empezar, sus movimientos y el saldo después de cada uno.

const enOrden = (a: MovimientoDto, b: MovimientoDto) => a.fecha.localeCompare(b.fecha) || a.creadoEn.localeCompare(b.creadoEn) || a.codigo.localeCompare(b.codigo);

function filasDeCuenta(c: SaldoDeCuenta, movimientos: readonly MovimientoDto[], documentos: Extras['documentos']): FilaDeHoja[] {
  const suyos = movimientos.filter((m) => m.cuentaId === c.cuentaId).sort(enOrden);
  let saldo = c.inicialCentimos;
  const filas: FilaDeHoja[] = suyos.map((m) => {
    const entra = m.tipo === 'ingreso';
    saldo += entra ? m.montoCentimos : -m.montoCentimos;
    return [m.fecha, m.codigo, m.contactoNombre ?? '', documentos?.get(m.contactoId ?? '') ?? '', detalleDeMovimiento(m), entra ? m.montoCentimos : null, entra ? null : m.montoCentimos, saldo];
  });
  const marca = (texto: string, centimos: number): FilaDeHoja => [null, null, null, null, texto, null, null, centimos];
  // Si lo sumado no llega al saldo del sistema, se dice: no se esconde.
  const falta = c.finalCentimos - saldo;
  return [
    { seccion: [c.nombre, notaDeCuenta(c.cuentaId, movimientos, c)].filter(Boolean).join(' · ') },
    marca('Saldo al empezar el mes', c.inicialCentimos),
    ...filas,
    ...(falta !== 0 ? [marca('Diferencia que no está en estas filas', falta)] : []),
    marca('Saldo al terminar el mes', c.finalCentimos),
  ];
}

/** Sin los saldos, o con la lista de movimientos cortada, un saldo corrido estaría mal: la hoja no sale. */
export function hojaDeCaja(movimientos: readonly MovimientoDto[], extras: Extras, completo: boolean, notas: string[]): Hoja[] {
  const { saldos, documentos } = extras;
  if (!saldos || saldos.length === 0 || !completo) return [];
  return [{
    nombre: 'Caja y bancos',
    titulo: 'Caja y bancos, cuenta por cuenta',
    notas,
    sinFiltro: true,
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Código', tipo: 'texto', ancho: 16 }, { titulo: 'Cliente o proveedor', tipo: 'texto', ancho: 26 }, { titulo: 'RUC / DNI', tipo: 'texto', ancho: 17 },
      { titulo: 'Detalle', tipo: 'texto', ancho: 48 }, { titulo: 'Entra', tipo: 'soles', ancho: 15 }, { titulo: 'Sale', tipo: 'soles', ancho: 15 }, { titulo: 'Saldo', tipo: 'soles', ancho: 16 },
    ],
    filas: saldos.flatMap((c) => filasDeCuenta(c, movimientos, documentos)),
  }];
}
