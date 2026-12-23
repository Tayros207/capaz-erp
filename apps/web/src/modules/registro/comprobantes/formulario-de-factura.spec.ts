import { describe, expect, it } from 'vitest';
import { POLITICA_FISCAL_POR_DEFECTO, type FacturaDto } from '@capaz/shared';
import { argumentosDeComprobante, validarComprobante } from './formulario-comprobante.ts';
import { formularioDeFactura, mesSiguiente } from './formulario-de-factura.ts';

const factura = (c: Partial<FacturaDto> = {}) => ({
  id: '0192f0c4-7b1e-7000-8000-0000000000a1', proveedorId: 'p1', proveedorNombre: 'Papelera Sur', serie: 'e001', numero: '00077', comprobante: 'E001-77', fecha: '2026-11-05', moneda: 'PEN',
  subtotalCentimos: 5_000, igvCentimos: 900, totalCentimos: 5_900, ordenCodigo: null, tipo: '01', conRucDelComprador: null, ...c,
}) as FacturaDto;
const politica = POLITICA_FISCAL_POR_DEFECTO;
const desde = (f: FacturaDto, accion: 'otro_mes' | 'tipo_de_cambio' = 'otro_mes', p = politica) => formularioDeFactura(f, { documento: 'RUC 20100070970', accion, politica: p });

describe('mesSiguiente', () => {
  it('pasa de diciembre a enero del año siguiente', () => {
    expect(mesSiguiente('2026-11')).toBe('2026-12');
    expect(mesSiguiente('2026-12')).toBe('2027-01');
    expect(mesSiguiente('2026-01')).toBe('2026-02');
  });
});

describe('anotar como comprobante una factura de Compras', () => {
  it('trae proveedor, serie, número, fecha, importes y su origen; propone el mes siguiente', () => {
    const f = desde(factura({ ordenCodigo: 'OC-2026-007' }));
    expect(f).toMatchObject({ sentido: 'compra', tipo: '01', serie: 'E001', numero: '00077', fecha: '2026-11-05', base: 5_000, igv: 900, noGravado: null, moneda: 'PEN', periodo: '2026-12', notas: 'Orden OC-2026-007', aviso: '' });
    expect(f.contacto).toEqual({ id: 'p1', nombre: 'Papelera Sur', detalle: 'RUC 20100070970' });
    expect(f.origen).toEqual({ tipo: 'factura_de_proveedor', id: '0192f0c4-7b1e-7000-8000-0000000000a1', codigo: 'E001-77' });
  });

  it('lo que sobra del total sobre la base y el IGV va como no gravado', () => {
    expect(desde(factura({ totalCentimos: 6_400 })).noGravado).toBe(500);
  });

  it('el tipo sale de la serie según las reglas de la empresa y, sin regla, es factura', () => {
    expect(desde(factura({ serie: 'B001' })).tipo).toBe('03');
    expect(desde(factura({ serie: 'XYZ9' })).tipo).toBe('01');
    expect(desde(factura({ serie: 'XYZ9' }), 'otro_mes', { ...politica, reglasDeSerie: [{ prefijo: 'XYZ', tipo: '12' }] }).tipo).toBe('12');
  });

  it('una boleta de Compras se anota como boleta, con lo que se dijo del RUC, aunque la serie parezca de factura', () => {
    const f = desde(factura({ tipo: '03', conRucDelComprador: true }));
    expect(f).toMatchObject({ tipo: '03', conRuc: true });
    expect(argumentosDeComprobante(f)).toMatchObject({ tipo: '03', conRucDelComprador: true });
  });

  it('en dólares avisa que falta el tipo de cambio y se queda en su mes', () => {
    const f = desde(factura({ moneda: 'USD' }), 'tipo_de_cambio');
    expect(f).toMatchObject({ moneda: 'USD', tipoCambio: '', periodo: '' });
    expect(f.aviso).toBe('Esta factura está en dólares: escribe el tipo de cambio para que sume.');
  });

  it('un número de Compras con letras avisa que se escriba como sale en el comprobante', () => {
    expect(desde(factura({ numero: '77-A' })).aviso).toContain('no es solo dígitos');
  });
});

describe('el mes en que se declara', () => {
  const lista = (extra = {}) => ({ ...desde(factura()), contacto: { id: 'p1', nombre: 'Papelera Sur' }, ...extra });

  it('se envía solo si es posterior a la emisión y en compras; nunca en ventas', () => {
    expect(argumentosDeComprobante(lista())).toMatchObject({ periodo: '2026-12', origenTipo: 'factura_de_proveedor' });
    expect(argumentosDeComprobante(lista({ periodo: '' }))).not.toHaveProperty('periodo');
    expect(argumentosDeComprobante(lista({ periodo: '2026-11' }))).not.toHaveProperty('periodo');
    expect(argumentosDeComprobante(lista({ sentido: 'venta' }))).not.toHaveProperty('periodo');
  });

  it('no puede ser anterior a la emisión', () => {
    expect(validarComprobante(lista({ periodo: '2026-10' })).periodo).toBe('No se puede declarar antes del mes de emisión.');
  });

  it('no puede pasar del plazo de la política: 12 meses es el máximo', () => {
    expect(validarComprobante(lista({ periodo: '2027-11' }), 12).periodo).toBeUndefined();
    expect(validarComprobante(lista({ periodo: '2027-12' }), 12).periodo).toBe('Pasaron más de 12 meses desde la emisión: ya no se puede declarar en ese mes.');
    expect(validarComprobante(lista({ periodo: '2026-12' }), 1).periodo).toBeUndefined();
    expect(validarComprobante(lista({ periodo: '2027-01' }), 1).periodo).toBe('Pasaron más de 1 mes desde la emisión: ya no se puede declarar en ese mes.');
  });

  it('sin mes elegido, o en ventas, no hay nada que revisar', () => {
    expect(validarComprobante(lista({ periodo: '' })).periodo).toBeUndefined();
    expect(validarComprobante(lista({ sentido: 'venta', periodo: '2026-10' })).periodo).toBeUndefined();
  });
});
