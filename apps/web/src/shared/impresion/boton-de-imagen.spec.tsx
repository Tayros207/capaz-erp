import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BarraDeImpresion } from './hoja-imprimible.tsx';

describe('BarraDeImpresion', () => {
  it('ofrece el documento como PDF y como imagen', () => {
    const html = renderToStaticMarkup(<BarraDeImpresion />);
    expect(html).toContain('Imprimir / Guardar como PDF');
    expect(html).toContain('Enviar / Guardar como imagen');
  });
});
