import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CasillaDeRuc, LineaDeSustento } from './linea-de-sustento.tsx';

const linea = (p: Partial<Parameters<typeof LineaDeSustento>[0]>) => renderToStaticMarkup(<LineaDeSustento tipo="03" conRucDelComprador proveedorEsNuevoRus regimen="rmt" {...p} />);

describe('LineaDeSustento', () => {
  it('una boleta del Nuevo RUS con el RUC de la empresa sirve como gasto con tope', () => {
    expect(linea({})).toContain('No descuenta IGV. Sirve como gasto con tope.');
  });
  it('la de una tienda que no es del Nuevo RUS no sirve y manda a pedir factura', () => {
    expect(linea({ proveedorEsNuevoRus: false })).toContain('pide factura');
  });
  it('en el Régimen Especial dice que el gasto no cambia la renta, y sin saber el régimen no lo afirma', () => {
    expect(linea({ regimen: 'rer' })).toContain('En tu régimen el gasto no cambia la renta.');
    expect(linea({ regimen: null })).not.toContain('régimen');
  });
});

describe('CasillaDeRuc', () => {
  it('es una casilla con su texto', () => {
    const h = renderToStaticMarkup(<CasillaDeRuc marcada alCambiar={() => undefined} />);
    expect(h).toContain('Salió con mi RUC');
    expect(h).toContain('checked');
  });
});
