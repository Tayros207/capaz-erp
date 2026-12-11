import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { POLITICA_FISCAL_POR_DEFECTO } from '@capaz/shared';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { TablaDeComprobantes } from './tabla-de-comprobantes.tsx';

const registro = (c: Partial<FilaDeRegistro>) => ({ baseCentimos: 100_000, igvCentimos: 18_000, totalCentimos: 118_000, suma: true, anulado: false, ...c }) as FilaDeRegistro;
const venta = (serie: string, numero: string, fechaEmision: string) => ({ sentido: 'venta' as const, tipo: '01' as const, serie, numero, fechaEmision }) as never;
const pintar = (sentido: 'compra' | 'venta', filas: readonly FilaDeRegistro[], anotados: readonly never[] = []) =>
  renderToStaticMarkup(<TablaDeComprobantes sentido={sentido} mes="2026-11" registro={filas} anotados={anotados} politica={POLITICA_FISCAL_POR_DEFECTO} fechaInicial="2026-11-30" alAnotar={() => undefined} />);

describe('TablaDeComprobantes · compras', () => {
  it('abre con una fila vacía con los campos de su hoja y la tasa de IGV de la política, sin poder cambiarla', () => {
    const h = pintar('compra', []);
    for (const campo of ['Fecha', 'Tipo', 'Serie y número', 'Proveedor', 'Total con IGV', 'Descripción (opcional)']) expect(h).toContain(campo);
    expect(h).toContain('value="2026-11-30"');
    expect(h).toContain('al 18 % (la tasa de tu empresa)');
    expect(h).not.toContain('Tasa de IGV');
    expect(h).toContain('placeholder="F008-27864"');
    expect(h).toContain('Escribe el total y Capaz separa la base y el IGV.');
  });

  it('no ofrece las notas de crédito y de débito: esas piden el comprobante que corrigen y van por la hoja con más detalle', () => {
    const h = pintar('compra', []);
    expect(h).not.toContain('Nota de crédito');
    expect(h).toContain('Factura');
    expect(h).toContain('Boleta de venta');
  });

  it('sin nada escrito no deja anotar', () => {
    expect(pintar('compra', [])).toMatch(/<button[^>]*disabled[^>]*>Anotar compra<\/button>/);
  });

  it('muestra cuánto va anotado en el mes para compararlo con su hoja', () => {
    const h = pintar('compra', [registro({}), registro({ baseCentimos: 50_000, igvCentimos: 9_000, totalCentimos: 59_000 }), registro({ anulado: true, baseCentimos: 0, igvCentimos: 0, totalCentimos: 0 })]);
    expect(h).toContain('En el registro del mes');
    expect(h).toContain('2 comprobantes');
    expect(h).toContain('S/ 1,770.00');
    expect(h).toContain('S/ 1,500.00');
    expect(h).toContain('S/ 270.00');
    expect(h).toContain('tu hoja de compras');
    expect(h).not.toContain('vienen de Compras');
    expect(h).not.toContain('no suma');
  });

  it('avisa cuántas vienen del módulo Compras y cuántas no suman por faltar el tipo de cambio', () => {
    const h = pintar('compra', [registro({ fuente: 'compras' }), registro({ fuente: 'compras' }), registro({ fuente: 'comprobante' }), registro({ fuente: 'compras', suma: false })]);
    expect(h).toContain('3 comprobantes');
    expect(h).toContain('2 vienen de Compras.');
    expect(h).toContain('1 en otra moneda no suma: anótala con su tipo de cambio.');
  });
});

describe('TablaDeComprobantes · ventas', () => {
  it('pide el cliente y propone el número que sigue al último anotado', () => {
    const h = pintar('venta', [], [venta('E001', '906', '2026-11-20'), venta('E001', '907', '2026-11-28')]);
    expect(h).toContain('value="E001-908"');
    expect(h).toContain('Cliente');
    expect(h).not.toContain('Proveedor');
    expect(h).toContain('Anotar venta');
  });

  it('con solo el número sugerido la fila cuenta como vacía y no deja anotar', () => {
    expect(pintar('venta', [], [venta('E001', '907', '2026-11-28')])).toMatch(/<button[^>]*disabled[^>]*>Anotar venta<\/button>/);
  });

  it('sin ventas anotadas no inventa un número', () => {
    expect(pintar('venta', [])).toContain('placeholder="E001-908"');
  });
});
