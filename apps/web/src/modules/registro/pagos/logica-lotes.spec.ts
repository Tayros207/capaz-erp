import { describe, expect, it } from 'vitest';
import type { FilaDeExportacion, LoteDePagoDto, PagoDto } from '@capaz/shared';
import {
  accionesDePagoDeLote, agruparPorBanco, aliasLlevaNumero, argumentosDeArmarLote, faltaPorPagarDelLote, lineasDeProblemaDeLote, loteEnBlanco, nombreSeguroDeArchivo, problemaDeSeleccionDeLote,
  resumenDeSeleccion, sePuedeAnularElLote, sePuedeExportarElLote, textoDeCantidadDePagos, textoDeCuentaPagadora, totalDeLaVista, validarLote,
} from './logica-lotes.ts';
import { SIN_PERMISOS_DE_PAGOS } from './logica-pagos.ts';

const pago = (id: string, montoCentimos: number, extra: Partial<PagoDto> = {}) => ({ id, montoCentimos, moneda: 'PEN' as const, estado: 'aprobado' as const, ...extra });
const PAGADOR = { ...SIN_PERMISOS_DE_PAGOS, ejecutar: true };

describe('selección de un lote', () => {
  const pagos = [pago('a', 10_050), pago('b', 20_000), pago('c', 5)];
  it('suma lo elegido en céntimos exactos', () => {
    expect(resumenDeSeleccion(pagos, new Set(['a', 'c']))).toEqual({ cantidad: 2, totalCentimos: 10_055, monedas: ['PEN'] });
    expect(resumenDeSeleccion(pagos, new Set())).toEqual({ cantidad: 0, totalCentimos: 0, monedas: [] });
  });
  it('no deja armar sin pagos, con más de 50, con dos monedas o con pagos no aprobados', () => {
    expect(problemaDeSeleccionDeLote(pagos, new Set())).toMatch(/al menos un pago/);
    const muchos = Array.from({ length: 51 }, (_, i) => pago(`p${i}`, 1));
    expect(problemaDeSeleccionDeLote(muchos, new Set(muchos.map((p) => p.id)))).toMatch(/hasta 50/);
    expect(problemaDeSeleccionDeLote([pago('a', 1), pago('d', 1, { moneda: 'USD' })], new Set(['a', 'd']))).toMatch(/una sola moneda/);
    expect(problemaDeSeleccionDeLote([pago('a', 1, { estado: 'pendiente' })], new Set(['a']))).toMatch(/aprobados/);
    expect(problemaDeSeleccionDeLote(pagos, new Set(['a', 'b']))).toBeNull();
  });
});

describe('formulario de armado', () => {
  it('el alias con un número de cuenta se rechaza, también con espacios y guiones', () => {
    expect(aliasLlevaNumero('BCP soles empresa')).toBe(false);
    expect(aliasLlevaNumero('1940 1234 5678')).toBe(true);
    expect(aliasLlevaNumero('cta 19401234')).toBe(true);
    expect(validarLote({ ...loteEnBlanco(), alias: '19401234567890' }).alias).toMatch(/no lleva números/);
    expect(validarLote({ ...loteEnBlanco(), ultimos4: '12345' }).ultimos4).toMatch(/últimas 4/);
    expect(validarLote({ ...loteEnBlanco(), alias: 'BCP soles', ultimos4: '4821' })).toEqual({});
  });
  it('solo viaja lo que se llenó', () => {
    expect(argumentosDeArmarLote(loteEnBlanco(), ['a', 'b'])).toEqual({ pagoIds: ['a', 'b'] });
    const f = { cuentaId: 'caja1', alias: ' BCP soles ', banco: 'bcp' as const, ultimos4: '4821' };
    expect(argumentosDeArmarLote(f, ['a'])).toEqual({ pagoIds: ['a'], cuentaId: 'caja1', cuentaPagadoraAlias: 'BCP soles', cuentaPagadoraBanco: 'bcp', cuentaPagadoraUltimos4: '4821' });
  });
  it('lee el mensaje del servidor línea por línea y suma las candidatas', () => {
    expect(lineasDeProblemaDeLote({ mensaje: 'PAG-1: la cuenta ya no está verificada; PAG-2: la deuda ya no está abierta' })).toEqual(['PAG-1: la cuenta ya no está verificada', 'PAG-2: la deuda ya no está abierta']);
    expect(lineasDeProblemaDeLote({ mensaje: 'Un pago falla\nOtro falla', candidatas: [{ id: 'x', nombre: 'PAG-3', detalle: 'sin cuenta' }] })).toEqual(['Un pago falla', 'Otro falla', 'PAG-3: sin cuenta']);
  });
  it('describe la cuenta pagadora con alias, banco y últimos cuatro', () => {
    expect(textoDeCuentaPagadora({ alias: 'BCP soles', banco: 'bcp', ultimos4: '4821' })).toBe('BCP soles · BCP ···4821');
    expect(textoDeCuentaPagadora({ alias: null, banco: null, ultimos4: null })).toBeNull();
  });
});

describe('acciones de un lote', () => {
  const lote = (estado: LoteDePagoDto['estado']) => ({ estado });
  it('marcar pagado, fallo y sacar: pago en lote, lote vivo y permiso de pagar', () => {
    expect(accionesDePagoDeLote({ estado: 'en_lote' }, lote('armado'), PAGADOR)).toEqual({ marcarPagado: true, fallo: true, sacar: true });
    expect(accionesDePagoDeLote({ estado: 'en_lote' }, lote('exportado'), PAGADOR).marcarPagado).toBe(true);
    expect(accionesDePagoDeLote({ estado: 'pagado' }, lote('exportado'), PAGADOR).marcarPagado).toBe(false);
    expect(accionesDePagoDeLote({ estado: 'en_lote' }, lote('cerrado'), PAGADOR).marcarPagado).toBe(false);
    expect(accionesDePagoDeLote({ estado: 'en_lote' }, lote('armado'), SIN_PERMISOS_DE_PAGOS).sacar).toBe(false);
  });
  it('exportar y anular el lote: solo vivo y con permiso', () => {
    expect(sePuedeExportarElLote(lote('armado'), PAGADOR)).toBe(true);
    expect(sePuedeExportarElLote(lote('anulado'), PAGADOR)).toBe(false);
    expect(sePuedeAnularElLote(lote('exportado'), SIN_PERMISOS_DE_PAGOS)).toBe(false);
  });
  it('lo que falta por pagar', () => {
    expect(faltaPorPagarDelLote({ totalCentimos: 30_000, totalPagadoCentimos: 10_050 })).toBe(19_950);
    expect(faltaPorPagarDelLote({ totalCentimos: 100, totalPagadoCentimos: 100 })).toBe(0);
  });
});

describe('nombre del archivo', () => {
  it('quita carpetas y caracteres raros, y usa un respaldo si no queda nada', () => {
    expect(nombreSeguroDeArchivo('lote-LOT-2026-0001.csv')).toBe('lote-LOT-2026-0001.csv');
    expect(nombreSeguroDeArchivo('../../etc/pasa:wd.csv')).toBe('-..-etc-pasa-wd.csv');
    expect(nombreSeguroDeArchivo('   ')).toBe('lote-de-pago.csv');
    expect(nombreSeguroDeArchivo('.hidden')).toBe('hidden');
  });
});

describe('vista imprimible', () => {
  const fila = (banco: FilaDeExportacion['banco'], nombreDeBanco: string, montoCentimos: number): FilaDeExportacion => ({
    pagoId: `${banco}${montoCentimos}`, codigoDePago: 'PAG-1', proveedor: 'Proveedor', banco, nombreDeBanco, tipoNumero: 'cuenta', numero: '19401234567890', titular: 'T', montoCentimos, moneda: 'PEN', concepto: 'c',
  });
  const filas = [fila('bcp', 'BCP', 10_050), fila('bcp', 'BCP', 20_000), fila('yape', 'Yape', 5_000)];
  it('agrupa por banco con cantidad y subtotal', () => {
    const g = agruparPorBanco(filas);
    expect(g.map((x) => [x.nombreDeBanco, x.cantidad, x.totalCentimos])).toEqual([['BCP', 2, 30_050], ['Yape', 1, 5_000]]);
  });
  it('comprueba que las filas sumen el total del servidor', () => {
    expect(totalDeLaVista({ filas, totalCentimos: 35_050 })).toEqual({ totalCentimos: 35_050, cuadra: true });
    expect(totalDeLaVista({ filas, totalCentimos: 35_000 }).cuadra).toBe(false);
  });
  it('cuenta pagos en singular y plural', () => {
    expect(textoDeCantidadDePagos(1)).toBe('1 pago');
    expect(textoDeCantidadDePagos(3)).toBe('3 pagos');
  });
});
