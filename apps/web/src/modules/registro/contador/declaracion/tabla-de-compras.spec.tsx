import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TablaDeCompras } from './tabla-de-compras.tsx';
import type { FilaDeRegistro } from './registros.ts';

const compra = (c: Partial<FilaDeRegistro>) => ({ baseCentimos: 100_000, igvCentimos: 18_000, totalCentimos: 118_000, suma: true, anulado: false, ...c }) as FilaDeRegistro;
const pintar = (compras: readonly FilaDeRegistro[]) => renderToStaticMarkup(<TablaDeCompras mes="2026-11" compras={compras} fechaInicial="2026-11-30" alAnotar={() => undefined} />);

describe('TablaDeCompras', () => {
  it('abre con una fila vacía con los campos de su hoja y la tasa de IGV al 18 %', () => {
    const h = pintar([]);
    for (const campo of ['Fecha', 'Tipo', 'Serie y número', 'Proveedor', 'Total con IGV', 'Descripción (opcional)']) expect(h).toContain(campo);
    expect(h).toContain('value="2026-11-30"');
    expect(h).toContain('value="18"');
    expect(h).toContain('placeholder="F008-27864"');
    expect(h).toContain('Escribe el total y Capaz separa la base y el IGV.');
  });

  it('sin nada escrito no deja anotar', () => {
    expect(pintar([])).toMatch(/<button[^>]*disabled[^>]*>Anotar compra<\/button>/);
  });

  it('muestra cuánto va anotado en el mes para compararlo con su hoja', () => {
    const h = pintar([compra({}), compra({ baseCentimos: 50_000, igvCentimos: 9_000, totalCentimos: 59_000 }), compra({ anulado: true, baseCentimos: 0, igvCentimos: 0, totalCentimos: 0 })]);
    expect(h).toContain('2 comprobantes');
    expect(h).toContain('S/ 1,770.00');
    expect(h).toContain('S/ 1,500.00');
    expect(h).toContain('S/ 270.00');
  });
});
