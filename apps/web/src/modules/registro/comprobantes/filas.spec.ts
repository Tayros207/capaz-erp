import { describe, expect, it } from 'vitest';
import { centimosSchema } from '@capaz/shared';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { agruparPorComprobante, argumentosDeGrupo, erroresDeGrupos, estaVacia, filaNueva, gruposConFilasIguales, gruposParaAnotar, pideTercero, separarComprobante, siguienteDe, siguienteDeVentas, tipoSugerido, totalesDelRegistro, validarFila, type FilaRapida } from './filas.ts';

const fila = (c: Partial<FilaRapida>): FilaRapida => ({ ...filaNueva(1, '2026-11-06'), ...c });
const proveedor = { id: '0198f4a0-0000-7000-8000-000000000001', nombre: 'Papelera Sur' };
const otroProveedor = { id: '0198f4a0-0000-7000-8000-000000000002', nombre: 'Insumos Norte' };
const monto = (n: number) => centimosSchema.parse(n);
const CONTEXTO = { sentido: 'compra', mes: '2026-11', mesesParaUsarCredito: 12 } as const;

describe('separar la serie y el número', () => {
  it.each([
    ['F001-1234', 'F001', '1234'],
    ['f001 - 1234', 'F001', '1234'],
    ['FEP1-50712', 'FEP1', '50712'],
    ['FCC1 N° 00315872', 'FCC1', '00315872'],
    ['  E001-2080 ', 'E001', '2080'],
    ['B001 125', 'B001', '125'],
  ])('«%s»', (texto, serie, numero) => {
    expect(separarComprobante(texto)).toEqual({ serie, numero });
  });
  it('sin separador o sin número no se entiende', () => {
    expect(separarComprobante('F00112345')).toBeNull();
    expect(separarComprobante('F008-')).toBeNull();
    expect(separarComprobante('')).toBeNull();
  });
});

describe('el tipo sigue a la serie según las reglas de la empresa', () => {
  const sugerir = (comprobante: string, tipo: FilaRapida['tipo'] = '01', reglas: Parameters<typeof tipoSugerido>[1] = [], extra: Partial<FilaRapida> = {}) =>
    tipoSugerido({ comprobante, tipo, tipoElegido: false, ...extra }, reglas, 'compra');
  it('reconoce boletas, notas de venta y facturas por su serie', () => {
    expect(sugerir('B001-12')).toBe('03');
    expect(sugerir('EB01-5')).toBe('03');
    expect(sugerir('NVP1-3')).toBe('00');
    expect(sugerir('FEP1-50712', '03')).toBe('01');
    expect(sugerir('E001-908', '03')).toBe('01');
  });
  it('una regla de la empresa manda sobre las de siempre', () => {
    expect(sugerir('FCT1-100')).toBe('01');
    expect(sugerir('FCT1-100', '01', [{ prefijo: 'FCT', tipo: '00' }])).toBe('00');
  });
  it('lo que la persona eligió, y los tipos que no siguen a la serie (ticket, recibo), no se tocan', () => {
    expect(sugerir('B001-12', '01', [], { tipoElegido: true })).toBe('01');
    expect(sugerir('F001-12', '12')).toBe('12');
    expect(sugerir('F001-12', '14')).toBe('14');
  });
  it('mientras la serie no se entiende, el tipo se queda', () => {
    expect(sugerir('B0')).toBe('01');
    expect(sugerir('X001-1', '03')).toBe('03');
  });
});

describe('el número que sigue', () => {
  it('suma uno y conserva los ceros', () => {
    expect(siguienteDe('E001-908')).toBe('E001-909');
    expect(siguienteDe('B001-00099')).toBe('B001-00100');
    expect(siguienteDe('sin numero')).toBe('');
  });
  it('en ventas sigue al último del tipo, también si está anulado, y no mezcla boletas con facturas', () => {
    const v = (tipo: '01' | '03', serie: string, numero: string, fechaEmision: string) => ({ sentido: 'venta' as const, tipo, serie, numero, fechaEmision });
    const lista = [v('01', 'E001', '906', '2026-11-20'), v('01', 'E001', '907', '2026-11-28'), v('03', 'EB01', '40', '2026-11-30'), { ...v('01', 'F009', '5', '2020-01-01'), sentido: 'compra' as const }];
    expect(siguienteDeVentas(lista, '01')).toBe('E001-908');
    expect(siguienteDeVentas(lista, '03')).toBe('EB01-41');
    expect(siguienteDeVentas([], '01')).toBe('');
  });
});

describe('revisar una fila', () => {
  it('una factura completa no tiene errores', () => {
    expect(validarFila(fila({ comprobante: 'F001-1234', tercero: proveedor, total: monto(118_000) }), CONTEXTO)).toEqual({});
  });
  it('faltan serie y número, proveedor y total', () => {
    expect(Object.keys(validarFila(fila({}), CONTEXTO))).toEqual(['comprobante', 'tercero', 'total']);
  });
  it('una factura de venta pide el cliente; una boleta no', () => {
    expect(validarFila(fila({ comprobante: 'E001-1', total: monto(500) }), { ...CONTEXTO, sentido: 'venta' }).tercero).toBe('Elige o crea el cliente.');
    expect(validarFila(fila({ tipo: '03', comprobante: 'EB01-1', total: monto(500) }), { ...CONTEXTO, sentido: 'venta' })).toEqual({});
    expect(pideTercero('03', 'venta')).toBe(false);
  });
  it('un total en cero no vale', () => {
    expect(validarFila(fila({ comprobante: 'F008-1', tercero: proveedor, total: monto(0) }), CONTEXTO).total).toBeDefined();
  });
  it('una boleta o un ticket de compra no piden proveedor', () => {
    expect(validarFila(fila({ tipo: '03', comprobante: 'B001-5', total: monto(500) }), CONTEXTO)).toEqual({});
    expect(validarFila(fila({ tipo: '00', comprobante: 'FCC1 N° 00315872', total: monto(5_000) }), CONTEXTO)).toEqual({});
  });
  it('una compra de un mes anterior se puede declarar este mes dentro del plazo de la política; una de un mes posterior no', () => {
    const base = { comprobante: 'F008-1', tercero: proveedor, total: monto(1_000) };
    expect(validarFila(fila({ ...base, fecha: '2026-09-30' }), CONTEXTO)).toEqual({});
    expect(validarFila(fila({ ...base, fecha: '2025-10-30' }), CONTEXTO).fecha).toContain('12 meses');
    expect(validarFila(fila({ ...base, fecha: '2026-09-30' }), { ...CONTEXTO, mesesParaUsarCredito: 1 }).fecha).toContain('1 meses');
    expect(validarFila(fila({ ...base, fecha: '2026-12-01' }), CONTEXTO).fecha).toContain('posterior');
  });
  it('una fila con solo el número sugerido sigue contando como vacía', () => {
    expect(estaVacia(filaNueva(1, '2026-11-06', '01', 'E001-908'))).toBe(true);
    expect(estaVacia({ ...filaNueva(1, '2026-11-06', '01', 'E001-908'), total: monto(100) })).toBe(false);
    expect(estaVacia({ ...filaNueva(1, '2026-11-06', '01', 'E001-908'), comprobante: 'E001-909' })).toBe(false);
  });
});

describe('las filas de un mismo comprobante son un solo comprobante', () => {
  it('suma los totales y junta las descripciones, como los productos de una factura en la hoja de cálculo', () => {
    const filas = [
      fila({ id: 1, comprobante: 'F001-1234', tercero: proveedor, total: monto(21_500), descripcion: '250 pliegos de folcote C14' }),
      fila({ id: 2, comprobante: 'f001 1234', tercero: proveedor, total: monto(22_360), descripcion: '260 pliegos de folcote C14' }),
      fila({ id: 3, comprobante: 'F001-1235', tercero: proveedor, total: monto(5_000) }),
    ];
    const grupos = agruparPorComprobante(filas, 'compra');
    expect(grupos).toHaveLength(2);
    expect(grupos[0]).toMatchObject({ serie: 'F001', numero: '1234', total: 43_860, descripcion: '250 pliegos de folcote C14 · 260 pliegos de folcote C14' });
    expect(grupos[0]?.filas.map((f) => f.id)).toEqual([1, 2]);
  });
  it('los ceros a la izquierda no hacen otro comprobante, pero otro proveedor sí', () => {
    const grupos = agruparPorComprobante([
      fila({ id: 1, comprobante: 'F001-0125', tercero: proveedor, total: monto(100) }),
      fila({ id: 2, comprobante: 'F001-125', tercero: proveedor, total: monto(100) }),
      fila({ id: 3, comprobante: 'F001-125', tercero: otroProveedor, total: monto(100) }),
    ], 'compra');
    expect(grupos.map((g) => g.total)).toEqual([200, 100]);
  });
  it('en ventas el cliente no separa comprobantes: el número es de quien factura', () => {
    expect(agruparPorComprobante([fila({ id: 1, comprobante: 'E001-9', total: monto(100) }), fila({ id: 2, comprobante: 'E001-9', tercero: proveedor, total: monto(50) })], 'venta')).toHaveLength(1);
  });
  it('las filas a medias no entran y un mismo comprobante con dos fechas se avisa en cada fila', () => {
    expect(agruparPorComprobante([fila({ comprobante: 'F008-1' }), fila({ total: monto(100) })], 'compra')).toEqual([]);
    const grupos = agruparPorComprobante([fila({ id: 1, comprobante: 'F008-1', tercero: proveedor, total: monto(100) }), fila({ id: 2, fecha: '2026-11-07', comprobante: 'F008-1', tercero: proveedor, total: monto(100) })], 'compra');
    expect([...erroresDeGrupos(grupos).keys()]).toEqual([1, 2]);
  });
});

describe('qué comprobantes se anotan ya', () => {
  it('si un producto de la factura tiene error, la factura entera espera', () => {
    const buena = fila({ id: 1, comprobante: 'F008-1', tercero: proveedor, total: monto(100) });
    const mala = fila({ id: 2, comprobante: 'F008-1', tercero: proveedor });
    const otra = fila({ id: 3, comprobante: 'F008-2', tercero: proveedor, total: monto(50) });
    const errores = new Map([[2, { total: 'Anota el total con IGV.' }]]);
    expect(gruposParaAnotar([buena, mala, otra], errores, 'compra').map((g) => g.numero)).toEqual(['2']);
    expect(gruposParaAnotar([buena, otra], new Map(), 'compra').map((g) => g.numero)).toEqual(['1', '2']);
  });
});

describe('lo que se envía al servidor', () => {
  const grupoDe = (f: Partial<FilaRapida>) => agruparPorComprobante([fila({ id: 1, ...f })], 'compra')[0]!;
  it('separa la base y el IGV del total con la tasa elegida y deja la descripción en las notas', () => {
    const a = argumentosDeGrupo(grupoDe({ comprobante: 'F001-1234', tercero: proveedor, total: monto(118_000), descripcion: ' 500 pliegos de cartulina ' }), { sentido: 'compra', mes: '2026-11', tasaIgv: 18_000 });
    expect(a).toMatchObject({ sentido: 'compra', tipo: '01', serie: 'F001', numero: '1234', fechaEmision: '2026-11-06', baseCentimos: 100_000, igvCentimos: 18_000, noGravadoCentimos: 0, moneda: 'PEN', contactoId: proveedor.id, notas: '500 pliegos de cartulina' });
    expect((a.baseCentimos ?? 0) + (a.igvCentimos ?? 0)).toBe(118_000);
    expect(a).not.toHaveProperty('periodo');
  });
  it('sin tasa todo el total va como base', () => {
    expect(argumentosDeGrupo(grupoDe({ comprobante: 'FCC1 N° 00315872', tipo: '00', total: monto(5_000) }), { sentido: 'compra', mes: '2026-11', tasaIgv: null })).toMatchObject({ baseCentimos: 5_000, igvCentimos: 0, serie: 'FCC1', numero: '00315872' });
  });
  it('una fila sin tercero ni descripción no manda esos campos', () => {
    const a = argumentosDeGrupo(grupoDe({ tipo: '03', comprobante: 'B001-5', total: monto(500) }), { sentido: 'compra', mes: '2026-11', tasaIgv: 18_000 });
    expect(a).not.toHaveProperty('contactoId');
    expect(a).not.toHaveProperty('notas');
  });
  it('una compra de un mes anterior se declara en el mes que se está anotando', () => {
    expect(argumentosDeGrupo(grupoDe({ fecha: '2026-10-28', comprobante: 'F008-1', tercero: proveedor, total: monto(1_180) }), { sentido: 'compra', mes: '2026-11', tasaIgv: 18_000 })).toMatchObject({ fechaEmision: '2026-10-28', periodo: '2026-11' });
  });
  it('en ventas manda el sentido de venta', () => {
    expect(argumentosDeGrupo(agruparPorComprobante([fila({ comprobante: 'E001-9', total: monto(1_180) })], 'venta')[0]!, { sentido: 'venta', mes: '2026-11', tasaIgv: 18_000 })).toMatchObject({ sentido: 'venta' });
  });
});

describe('lo ya anotado del mes', () => {
  const registro = (c: Partial<FilaDeRegistro>) => ({ baseCentimos: 1_000, igvCentimos: 180, totalCentimos: 1_180, suma: true, anulado: false, ...c }) as FilaDeRegistro;
  it('suma los vigentes y deja fuera anulados y los que no suman, pero cuenta aparte los que no suman', () => {
    expect(totalesDelRegistro([registro({}), registro({ baseCentimos: 2_000, igvCentimos: 360, totalCentimos: 2_360 }), registro({ anulado: true, totalCentimos: 0, baseCentimos: 0, igvCentimos: 0 }), registro({ suma: false })])).toEqual({ cantidad: 2, total: 3_540, base: 3_000, igv: 540, deCompras: 0, sinSumar: 1 });
  });

  it('dice cuántos de los que suman vienen del módulo Compras (ya están dentro del total)', () => {
    const t = totalesDelRegistro([registro({ fuente: 'compras' }), registro({ fuente: 'comprobante' }), registro({ fuente: 'compras', suma: false }), registro({ fuente: 'compras', anulado: true })]);
    expect(t).toMatchObject({ cantidad: 2, total: 2_360, deCompras: 1, sinSumar: 1 });
  });
});

describe('filas iguales dentro de una misma factura', () => {
  const linea = (id: number, descripcion: string, total: number, comprobante = 'F001-1234') => fila({ id, comprobante, tercero: proveedor, descripcion, total: monto(total) });

  it('avisa si dos filas del mismo comprobante tienen el mismo importe y la misma descripción, aunque cambie el espacio o la mayúscula', () => {
    const grupos = agruparPorComprobante([linea(1, '135 pliegos de bond', 3_510), linea(2, ' 135 PLIEGOS  DE BOND', 3_510)], 'compra');
    expect(gruposConFilasIguales(grupos).map((g) => `${g.serie}-${g.numero}`)).toEqual(['F001-1234']);
  });

  it('no avisa si cambia el importe o la descripción, ni con una sola fila', () => {
    const distintas = agruparPorComprobante([linea(1, 'bond', 3_510), linea(2, 'bond', 3_600), linea(3, 'couche', 3_510)], 'compra');
    expect(gruposConFilasIguales(distintas)).toEqual([]);
    expect(gruposConFilasIguales(agruparPorComprobante([linea(4, 'bond', 3_510)], 'compra'))).toEqual([]);
  });

  it('dos facturas distintas con la misma línea no son un aviso', () => {
    const grupos = agruparPorComprobante([linea(1, 'bond', 3_510, 'F008-1'), linea(2, 'bond', 3_510, 'F008-2')], 'compra');
    expect(gruposConFilasIguales(grupos)).toEqual([]);
  });
});

describe('una boleta de compra en la tabla rápida', () => {
  const boleta = (c: Partial<FilaRapida> = {}) => agruparPorComprobante([fila({ tipo: '03', comprobante: 'B001-7', total: monto(11_800), ...c })], 'compra')[0]!;
  it('dice si salió con el RUC de la empresa; la factura no lo pregunta', () => {
    expect(argumentosDeGrupo(boleta({ conRuc: true }), { sentido: 'compra', mes: '2026-11', tasaIgv: 18_000 })).toMatchObject({ tipo: '03', conRucDelComprador: true });
    expect(argumentosDeGrupo(boleta(), { sentido: 'compra', mes: '2026-11', tasaIgv: 18_000 })).toMatchObject({ conRucDelComprador: false });
    expect(argumentosDeGrupo(boleta({ tipo: '01', conRuc: true }), { sentido: 'compra', mes: '2026-11', tasaIgv: 18_000 })).not.toHaveProperty('conRucDelComprador');
    expect(argumentosDeGrupo(boleta({ conRuc: true }), { sentido: 'venta', mes: '2026-11', tasaIgv: 18_000 })).not.toHaveProperty('conRucDelComprador');
  });
  it('con tasa 0 (proveedor del Nuevo RUS) todo el total es base', () => {
    expect(argumentosDeGrupo(boleta(), { sentido: 'compra', mes: '2026-11', tasaIgv: 0 })).toMatchObject({ baseCentimos: 11_800, igvCentimos: 0 });
  });
});
