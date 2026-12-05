import { describe, expect, it } from 'vitest';
import { altoDeFila, letraDeColumna, serieDeFecha, xmlDeHoja, type Hoja } from './hoja.ts';
import { leerCsvPropio } from './leer-csv.ts';
import { crearLibro, nombreDeHoja } from './libro.ts';
import { crc32 } from './zip.ts';

const HOJA: Hoja = {
  nombre: 'Movimientos', titulo: 'Dinero', notas: ['Empresa', 'Noviembre 2026'],
  columnas: [{ titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Detalle', tipo: 'texto', ancho: 20 }, { titulo: 'Monto', tipo: 'soles', ancho: 14, total: true }],
  filas: [['2026-11-05', '=1+1 <b> & "x"', 123450], ['2026-11-06', 'otro', -50]],
};

describe('hoja de Excel', () => {
  it('nombra las columnas y cuenta las fechas como Excel', () => {
    expect([0, 25, 26, 27].map(letraDeColumna)).toEqual(['A', 'Z', 'AA', 'AB']);
    expect(serieDeFecha('2026-01-01')).toBe(46023);
    expect(serieDeFecha('sin fecha')).toBeNull();
  });

  it('escribe soles como número, fecha como fecha y el texto nunca como fórmula', () => {
    const xml = xmlDeHoja(HOJA);
    expect(xml).toContain('<v>1234.5</v>');
    expect(xml).toContain(`<v>${serieDeFecha('2026-11-05')}</v>`);
    expect(xml).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;b&gt; &amp; &quot;x&quot;</t>');
    expect(xml).not.toContain('<f>1+1');
  });

  it('fija el encabezado, filtra solo los datos y suma al final', () => {
    const xml = xmlDeHoja(HOJA);
    expect(xml).toContain('<pane ySplit="5" topLeftCell="A6"');
    expect(xml).toContain('<autoFilter ref="A5:C7"/>');
    expect(xml).toContain('<f>SUBTOTAL(9,C6:C7)</f><v>1234</v>');
  });

  it('sin filas lo dice y no pone filtro ni total', () => {
    const xml = xmlDeHoja({ ...HOJA, filas: [] });
    expect(xml).toContain('No hay datos en este periodo.');
    expect(xml).not.toMatch(/autoFilter|SUBTOTAL/);
  });

  it('da más alto a las filas con texto largo o varios renglones', () => {
    expect(altoDeFila(['2026-11-05', 'corto', 1], HOJA.columnas)).toBeLessThan(altoDeFila(['2026-11-05', 'uno\ndos\ntres', 1], HOJA.columnas));
    expect(altoDeFila(['2026-11-05', 'x\n'.repeat(60), 1], HOJA.columnas)).toBe(409);
  });
});

describe('libro', () => {
  it('es un ZIP con sus partes y el CRC correcto', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const bytes = crearLibro([HOJA, { ...HOJA, nombre: 'Por cobrar' }]);
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const texto = new TextDecoder().decode(bytes);
    for (const parte of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet2.xml']) expect(texto).toContain(parte);
    expect(texto).toContain("'Por cobrar'!$A$5:$C$7");
  });

  it('limpia los nombres de pestaña', () => {
    expect(nombreDeHoja('Por [cobrar]/pagar: ' + 'x'.repeat(40))).toHaveLength(31);
    expect(nombreDeHoja('a/b')).toBe('a b');
  });
});

describe('CSV del propio ERP', () => {
  it('lee comillas, saltos de línea y quita la protección de fórmulas', () => {
    expect(leerCsvPropio('﻿a,b\r\n"x, ""y""\nz",\'=1\r\n,\r\n')).toEqual([['a', 'b'], ['x, "y"\nz', '=1'], ['', '']]);
  });
});
