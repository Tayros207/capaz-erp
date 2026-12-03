import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BarraDeImpresion, HojaImprimible } from './hoja-imprimible.tsx';

describe('BarraDeImpresion', () => {
  it('ofrece el documento como PDF y como imagen', () => {
    const html = renderToStaticMarkup(<BarraDeImpresion />);
    expect(html).toContain('Imprimir / Guardar como PDF');
    expect(html).toContain('Enviar / Guardar como imagen');
  });
});

describe('encabezado del documento', () => {
  it('pone el tipo, el número y la validez en el recuadro del documento', () => {
    const html = renderToStaticMarkup(
      <HojaImprimible titulo="Cotización COT-2026-0042" vigencia="Válida hasta el 18/12/2026" empresa={{ razonSocial: 'Imprenta de Ejemplo', ruc: '20000000001' }}>x</HojaImprimible>,
    );
    expect(html).toMatch(/class="doc-caja".*class="doc-tipo">Cotización<.*class="doc-numero">COT-2026-0042<.*Válida hasta el 18\/12\/2026/);
  });
});
