import { describe, expect, it } from 'vitest';
import { centimosSchema } from '@capaz/shared';
import { argumentosDeFila, filaNueva, separarComprobante, tipoSugerido, totalesDelRegistro, validarFila, type FilaRapida } from './filas-rapidas.ts';
import type { FilaDeRegistro } from './registros.ts';

const fila = (c: Partial<FilaRapida>): FilaRapida => ({ ...filaNueva(1, '2026-11-06'), ...c });
const proveedor = { id: '0198f4a0-0000-7000-8000-000000000001', nombre: 'Punto Azul Distribuidores S.C.R.L.' };

describe('separar la serie y el número', () => {
  it.each([
    ['F008-27864', 'F008', '27864'],
    ['f008 - 27864', 'F008', '27864'],
    ['FEP1-43223', 'FEP1', '43223'],
    ['FCC1 N° 08576672', 'FCC1', '08576672'],
    ['  E001-1409 ', 'E001', '1409'],
    ['B001 125', 'B001', '125'],
  ])('«%s»', (texto, serie, numero) => {
    expect(separarComprobante(texto)).toEqual(serie === null ? null : { serie, numero });
  });
  it('sin separador o sin número no se entiende', () => {
    expect(separarComprobante('F00827864')).toBeNull();
    expect(separarComprobante('F008-')).toBeNull();
    expect(separarComprobante('')).toBeNull();
  });
});

describe('el tipo sigue a la serie solo entre factura y boleta', () => {
  it('una serie B pasa de factura a boleta y vuelve', () => {
    expect(tipoSugerido('B001-12', '01')).toBe('03');
    expect(tipoSugerido('F001-12', '03')).toBe('01');
  });
  it('lo que la persona eligió (otro, ticket, nota) no se toca', () => {
    expect(tipoSugerido('B001-12', '00')).toBe('00');
    expect(tipoSugerido('F001-12', '12')).toBe('12');
  });
  it('mientras la serie no se entiende, el tipo se queda', () => {
    expect(tipoSugerido('B0', '01')).toBe('01');
  });
});

describe('revisar una fila', () => {
  it('una factura completa no tiene errores', () => {
    expect(validarFila(fila({ comprobante: 'F008-27864', proveedor, total: centimosSchema.parse(107_700) }))).toEqual({});
  });
  it('faltan serie y número, proveedor y total', () => {
    expect(Object.keys(validarFila(fila({})))).toEqual(['comprobante', 'proveedor', 'total']);
  });
  it('un total en cero no vale', () => {
    expect(validarFila(fila({ comprobante: 'F008-1', proveedor, total: centimosSchema.parse(0) })).total).toBeDefined();
  });
  it('una boleta o un ticket no piden proveedor', () => {
    expect(validarFila(fila({ tipo: '03', comprobante: 'B001-5', total: centimosSchema.parse(500) }))).toEqual({});
    expect(validarFila(fila({ tipo: '00', comprobante: 'FCC1 N° 08576672', total: centimosSchema.parse(5_000) }))).toEqual({});
  });
});

describe('lo que se envía al servidor', () => {
  it('separa la base y el IGV del total con la tasa elegida y deja la descripción en las notas', () => {
    const a = argumentosDeFila(fila({ comprobante: 'F008-27864', proveedor, total: centimosSchema.parse(107_700), descripcion: ' 500 pliegos de cartulina ' }), 18_000);
    expect(a).toMatchObject({ sentido: 'compra', tipo: '01', serie: 'F008', numero: '27864', fechaEmision: '2026-11-06', baseCentimos: 91_271, igvCentimos: 16_429, noGravadoCentimos: 0, moneda: 'PEN', contactoId: proveedor.id, notas: '500 pliegos de cartulina' });
    expect((a?.baseCentimos ?? 0) + (a?.igvCentimos ?? 0)).toBe(107_700);
  });
  it('sin tasa todo el total va como base', () => {
    expect(argumentosDeFila(fila({ comprobante: 'FCC1 N° 08576672', tipo: '00', total: centimosSchema.parse(5_000) }), null)).toMatchObject({ baseCentimos: 5_000, igvCentimos: 0, serie: 'FCC1', numero: '08576672' });
  });
  it('una fila sin proveedor ni descripción no manda esos campos', () => {
    const a = argumentosDeFila(fila({ tipo: '03', comprobante: 'B001-5', total: centimosSchema.parse(500) }), 18_000);
    expect(a).not.toHaveProperty('contactoId');
    expect(a).not.toHaveProperty('notas');
  });
  it('si falta algo no hay nada que enviar', () => {
    expect(argumentosDeFila(fila({ comprobante: 'F008-1' }), 18_000)).toBeNull();
  });
});

describe('lo ya anotado del mes', () => {
  const registro = (c: Partial<FilaDeRegistro>) => ({ baseCentimos: 1_000, igvCentimos: 180, totalCentimos: 1_180, suma: true, anulado: false, ...c }) as FilaDeRegistro;
  it('suma los vigentes y deja fuera anulados y los que no suman', () => {
    expect(totalesDelRegistro([registro({}), registro({ baseCentimos: 2_000, igvCentimos: 360, totalCentimos: 2_360 }), registro({ anulado: true, totalCentimos: 0, baseCentimos: 0, igvCentimos: 0 }), registro({ suma: false })])).toEqual({ cantidad: 2, total: 3_540, base: 3_000, igv: 540 });
  });
});
