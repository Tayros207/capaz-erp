import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { POLITICA_FISCAL_POR_DEFECTO, type FacturaDto } from '@capaz/shared';
import { formularioVacio } from './formulario-comprobante.ts';
import { formularioDeFactura } from './formulario-de-factura.ts';
import { CampoDeMesDeDeclaracion, TextoDeOrigen } from './hoja-comprobante-partes.tsx';

const factura = { id: '0192f0c4-7b1e-7000-8000-0000000000a1', proveedorId: 'p1', proveedorNombre: 'Papelera Sur', serie: 'E001', numero: '77', comprobante: 'E001-77', fecha: '2026-11-05', moneda: 'PEN', subtotalCentimos: 5_000, igvCentimos: 900, totalCentimos: 5_900, ordenCodigo: null } as FacturaDto;
const deFactura = (accion: 'otro_mes' | 'tipo_de_cambio') => formularioDeFactura(factura, { documento: undefined, accion, politica: POLITICA_FISCAL_POR_DEFECTO });
const campo = (form: ReturnType<typeof formularioVacio>, meses = 12) => renderToStaticMarkup(<CampoDeMesDeDeclaracion form={form} error={undefined} mesesParaUsarCredito={meses} alCambiar={() => undefined} />);

describe('TextoDeOrigen', () => {
  it('sin origen no dice nada', () => {
    expect(renderToStaticMarkup(<TextoDeOrigen form={formularioVacio('compra', '2026-11-05')} />)).toBe('');
  });

  it('una factura de Compras explica que cuenta una sola vez en el mes que se elija', () => {
    const h = renderToStaticMarkup(<TextoDeOrigen form={deFactura('otro_mes')} />);
    expect(h).toContain('De la factura E001-77 registrada en Compras. Al anotarla aquí cuenta una sola vez, en el mes que elijas.');
  });

  it('un pedido sigue diciendo de qué pedido sale', () => {
    const h = renderToStaticMarkup(<TextoDeOrigen form={{ ...formularioVacio('venta', '2026-11-05'), origen: { tipo: 'pedido', id: 'p1', codigo: 'PED-1' } }} />);
    expect(h).toContain('Del pedido PED-1.');
  });
});

describe('CampoDeMesDeDeclaracion', () => {
  it('solo se pide en compras', () => {
    expect(campo(formularioVacio('venta', '2026-11-05'))).toBe('');
  });

  it('en una compra muestra el mes de la emisión y dice cuántos meses se pueden esperar', () => {
    const h = campo(formularioVacio('compra', '2026-11-05'));
    expect(h).toContain('Mes en que se declara');
    expect(h).toContain('value="2026-11"');
    expect(h).toContain('hasta 12 meses después');
    expect(campo(formularioVacio('compra', '2026-11-05'), 1)).toContain('hasta 1 mes después');
    expect(h).not.toContain('consúltalo con tu contador');
  });

  it('una factura de Compras movida a otro mes avisa que lo ya presentado no se corrige', () => {
    const h = campo(deFactura('otro_mes'));
    expect(h).toContain('value="2026-12"');
    expect(h).toContain('Si ya declaraste noviembre de 2026 con esta factura, cambiarla de mes no corrige lo que presentaste: consúltalo con tu contador.');
  });

  it('una factura que se queda en su mes (para darle su tipo de cambio) no lleva ese aviso', () => {
    expect(campo(deFactura('tipo_de_cambio'))).not.toContain('consúltalo con tu contador');
  });

  it('una compra anotada a mano para un mes posterior no lleva ese aviso: no había nada declarado', () => {
    expect(campo({ ...formularioVacio('compra', '2026-11-05'), periodo: '2026-12' })).not.toContain('consúltalo con tu contador');
  });
});
