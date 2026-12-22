import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { ResumenDelMes } from './resumen-del-mes.tsx';

const registro = (c: Partial<FilaDeRegistro>) => ({ baseCentimos: 100_000, igvCentimos: 18_000, totalCentimos: 118_000, suma: true, anulado: false, ...c }) as FilaDeRegistro;
const pintar = (filas: readonly FilaDeRegistro[]) => renderToStaticMarkup(<ResumenDelMes registro={filas} sentido="compra" />);

describe('ResumenDelMes', () => {
  it('muestra cuánto va anotado, sin contar lo anulado', () => {
    const h = pintar([registro({}), registro({ baseCentimos: 50_000, igvCentimos: 9_000, totalCentimos: 59_000 }), registro({ anulado: true, baseCentimos: 0, igvCentimos: 0, totalCentimos: 0 })]);
    expect(h).toContain('>2<');
    expect(h).toContain('S/ 1,770.00');
    expect(h).toContain('S/ 1,500.00');
    expect(h).toContain('S/ 270.00');
    expect(h).not.toContain('de Compras.');
    expect(h).not.toContain('no suma');
  });

  it('avisa cuántas vienen del módulo Compras y cuántas no suman por faltar el tipo de cambio', () => {
    const h = pintar([registro({ fuente: 'compras' }), registro({ fuente: 'compras' }), registro({ fuente: 'comprobante' }), registro({ fuente: 'compras', suma: false })]);
    expect(h).toContain('2 vienen de Compras.');
    expect(h).toContain('1 en otra moneda no suma: anótala con su tipo de cambio.');
  });
});
