import { describe, expect, it } from 'vitest';
import type { FilaDeExportacion } from '@capaz/shared';
import { armarCsv, celdaDeCsv, montoComoDecimal, neutralizarFormula, nombreDeArchivoDeLote, ordenarPorBanco, totalesPorBanco } from './pagos-csv.js';

const fila = (c: Partial<FilaDeExportacion> = {}): FilaDeExportacion => ({
  pagoId: 'x',
  codigoDePago: 'PAG-2026-0001',
  proveedor: 'Papelera Lima',
  banco: 'bcp',
  nombreDeBanco: 'BCP',
  tipoNumero: 'cuenta',
  numero: '19412345670123',
  titular: 'Papelera Lima SAC',
  montoCentimos: 123_450,
  moneda: 'PEN',
  concepto: 'Resmas A4',
  ...c,
});

describe('montos del CSV', () => {
  it('céntimos enteros a decimal exacto', () => {
    expect([0, 5, 99, 100, 123_456, 100_000_000_001].map(montoComoDecimal)).toEqual(['0.00', '0.05', '0.99', '1.00', '1234.56', '1000000000.01']);
  });
  it('rechaza decimales y negativos', () => {
    expect(() => montoComoDecimal(1.5)).toThrow(RangeError);
    expect(() => montoComoDecimal(-1)).toThrow(RangeError);
  });
});

describe('celdas del CSV', () => {
  it('lo normal queda igual', () => {
    expect(celdaDeCsv('Papelera Lima')).toBe('Papelera Lima');
  });
  it('las comas, comillas y saltos de línea van entre comillas con las internas duplicadas', () => {
    expect(celdaDeCsv('Papelera "Lima", SAC')).toBe('"Papelera ""Lima"", SAC"');
    expect(celdaDeCsv('dos\nlíneas')).toBe('"dos\nlíneas"');
  });
  it('lo que empieza con = + - @ lleva una comilla simple delante', () => {
    for (const v of ['=SUMA(A1)', '+51999', '-2', '@usuario', '\tx', '\rx']) expect(neutralizarFormula(v)).toBe(`'${v}`);
    expect(celdaDeCsv('=HYPERLINK("http://malo","clic")')).toBe(`"'=HYPERLINK(""http://malo"",""clic"")"`);
    expect(celdaDeCsv('a=b')).toBe('a=b');
  });
});

describe('el archivo', () => {
  it('trae cabecera, líneas con CRLF y termina en salto de línea', () => {
    const csv = armarCsv([fila()]);
    expect(csv).toBe('proveedor,banco,tipo_de_numero,numero,titular,monto,moneda,concepto,codigo_del_pago\r\nPapelera Lima,BCP,cuenta,19412345670123,Papelera Lima SAC,1234.50,PEN,Resmas A4,PAG-2026-0001\r\n');
  });

  it('va ordenado por banco, luego proveedor y código', () => {
    const filas = [
      fila({ nombreDeBanco: 'Yape', banco: 'yape', proveedor: 'Zeta', codigoDePago: 'PAG-2026-0004' }),
      fila({ nombreDeBanco: 'BCP', proveedor: 'Beta', codigoDePago: 'PAG-2026-0003' }),
      fila({ nombreDeBanco: 'BBVA', banco: 'bbva', proveedor: 'Alfa', codigoDePago: 'PAG-2026-0002' }),
      fila({ nombreDeBanco: 'BCP', proveedor: 'Alfa', codigoDePago: 'PAG-2026-0005' }),
    ];
    expect(ordenarPorBanco(filas).map((f) => f.codigoDePago)).toEqual(['PAG-2026-0002', 'PAG-2026-0005', 'PAG-2026-0003', 'PAG-2026-0004']);
    const lineas = armarCsv(filas).trim().split('\r\n');
    expect(lineas).toHaveLength(5);
    expect(lineas[1]).toContain('BBVA');
  });

  it('no modifica la lista que recibe', () => {
    const filas = [fila({ nombreDeBanco: 'Yape', banco: 'yape' }), fila()];
    ordenarPorBanco(filas);
    expect(filas[0]!.banco).toBe('yape');
  });

  it('totales por banco', () => {
    const t = totalesPorBanco([fila(), fila({ montoCentimos: 1_000 }), fila({ banco: 'yape', nombreDeBanco: 'Yape', montoCentimos: 500 })]);
    expect(t).toEqual([
      { banco: 'bcp', nombreDeBanco: 'BCP', cantidad: 2, totalCentimos: 124_450 },
      { banco: 'yape', nombreDeBanco: 'Yape', cantidad: 1, totalCentimos: 500 },
    ]);
  });

  it('el nombre del archivo sale del código del lote', () => {
    expect(nombreDeArchivoDeLote('LOT-2026-0003')).toBe('lot-2026-0003.csv');
  });
});
