import { describe, expect, it } from 'vitest';
import type { AcuerdoDePagoDto, Centimos, DescuentoPropuestoDto, FilaDePagoDto, PagoAlPersonalDto } from '@capaz/shared';
import {
  acuerdoInicial, aPagarDeFila, argumentosDeAcuerdo, argumentosDePagar, argumentosDePreparar, cuentaCorta, cuentaSinCambios, faltaElMonto, filasDeLaCuenta, insigniaDeFila, lineaNueva, pagosAproximados, porHacerDeFila,
  porHacerDePago, quedaPorDescontar, rangoDeMes, resumenDeAnteriores, textoDeAcuerdo, textoDeAsistencia, textoDePeriodo, textoPorPagar, totalesDelFormulario, validarAcuerdo, validarPago, validarPorFalta,
} from './logica-pagos.ts';

const c = (n: number) => n as Centimos;
const HOY = '2026-12-19';
const semana = { desde: '2026-12-14', hasta: '2026-12-20' };
const acuerdo: AcuerdoDePagoDto = { id: 'ac', colaboradorId: 'rosa', periodo: 'semanal', montoCentimos: 35_000, medioHabitual: 'yape', porFaltaCentimos: null, vigenteDesde: '2026-12-01', vigente: true, creadoEn: '2026-12-01T10:00:00.000Z' };
const debe = (adelantoId: string, saldoCentimos: number, montoCentimos: number): DescuentoPropuestoDto => ({ adelantoId, codigo: `ADE-2026-${adelantoId}`, fecha: '2026-12-10', saldoCentimos, cuotaCentimos: null, montoCentimos, pausado: false });
const concepto = (extra: Partial<PagoAlPersonalDto['conceptos'][number]>): PagoAlPersonalDto['conceptos'][number] => ({ tipo: 'descuento', clase: 'falta', montoCentimos: 1_000, descripcion: null, adelantoId: null, adelantoCodigo: null, adelantoSaldoCentimos: null, ...extra });
const pago = (extra: Partial<PagoAlPersonalDto> = {}): PagoAlPersonalDto => ({
  id: 'p1', codigo: null, colaboradorId: 'rosa', colaboradorNombre: 'Rosa Mamani', colaboradorDocumento: 'DNI 45871236', periodoDesde: semana.desde, periodoHasta: semana.hasta, baseCentimos: 35_000, extrasCentimos: 0,
  descuentosCentimos: 0, aPagarCentimos: 35_000, estado: 'pendiente', pagadoEl: null, medioDePago: null, numeroDeOperacion: null, pagadoPor: null, pagadoEn: null, nota: null, tipo: 'periodo', tieneComprobante: false, reemplazaA: null, anuladoEn: null, anuladoPor: null,
  motivoAnulacion: null, creadoPor: 'u', creadoEn: '2026-12-19T10:00:00.000Z', conceptos: [], ...extra,
});
const fila = (extra: Partial<FilaDePagoDto> = {}): FilaDePagoDto => ({
  colaboradorId: 'rosa', colaboradorNombre: 'Rosa Mamani', cargo: 'Prensista', acuerdo, periodo: semana, situacion: 'por_pagar', pago: null,
  propuesta: { baseCentimos: 35_000, descuentos: [debe('0004', 10_000, 10_000)], aPagarCentimos: 25_000 }, adelantos: [debe('0004', 10_000, 10_000)], asistencia: { presentes: 4, tardanzas: 2, faltas: 1, permisos: 0, descansos: 0 }, faltaSugerida: null, periodoRecortado: false, ...extra,
});

describe('textos de la lista', () => {
  it('período, total por pagar y asistencia', () => {
    expect(textoDePeriodo(semana)).toBe('14 al 20 dic');
    expect(textoDePeriodo({ desde: '2026-12-28', hasta: '2027-01-03' })).toBe('28 dic al 3 ene');
    expect(textoDePeriodo({ desde: '2026-12-05', hasta: '2026-12-05' })).toBe('5 dic');
    expect(textoPorPagar({ personas: 4, totalCentimos: 148_000 })).toBe('Por pagar: 4 personas · S/ 1,480.00');
    expect(textoPorPagar({ personas: 1, totalCentimos: 35_000 })).toBe('Por pagar: 1 persona · S/ 350.00');
    expect(textoPorPagar({ personas: 0, totalCentimos: 0 })).toBe('Todos están al día');
    expect(textoDeAsistencia(fila().asistencia)).toBe('1 falta · 2 tardanzas');
    expect(textoDeAsistencia({ presentes: 5, tardanzas: 0, faltas: 0, permisos: 0, descansos: 1 })).toBe('Sin faltas ni tardanzas');
    expect(textoDeAsistencia(null)).toBe('Sin asistencia marcada en el período');
  });
  it('la tarjeta: a pagar, la cuenta corta y la insignia', () => {
    expect(aPagarDeFila(fila())).toBe(25_000);
    expect(cuentaCorta(fila())).toBe('S/ 350.00 − adelantos S/ 100.00');
    expect(cuentaCorta(fila({ propuesta: { baseCentimos: 35_000, descuentos: [], aPagarCentimos: 35_000 } }))).toBe('');
    const guardado = pago({ extrasCentimos: 2_000, descuentosCentimos: 1_000, aPagarCentimos: 36_000, conceptos: [concepto({ tipo: 'extra', clase: 'bono', montoCentimos: 2_000 }), concepto({})] });
    expect(cuentaCorta(fila({ pago: guardado, propuesta: null }))).toBe('S/ 350.00 + extras S/ 20.00 − descuentos S/ 10.00');
    expect(aPagarDeFila(fila({ pago: null, propuesta: null, situacion: 'sin_acuerdo' }))).toBeNull();
    expect(insigniaDeFila(fila())).toBe('Por pagar');
    expect(insigniaDeFila(fila({ situacion: 'atrasado' }))).toBe('Atrasado');
    expect(insigniaDeFila(fila({ situacion: 'pagado', pago: pago({ estado: 'pagado', pagadoEl: '2026-12-13' }) }))).toBe('Pagado 13/12');
  });
});

describe('cómo se le paga', () => {
  it('valida el monto y arma los argumentos y el texto', () => {
    expect(validarAcuerdo(acuerdoInicial())).toMatch(/cuánto gana/);
    expect(acuerdoInicial(acuerdo)).toEqual({ monto: 35_000, periodo: 'semanal', medio: 'yape', porFalta: null });
    expect(argumentosDeAcuerdo('rosa', { monto: c(150_000), periodo: 'mensual', medio: 'transferencia', porFalta: null })).toEqual({ colaboradorId: 'rosa', periodo: 'mensual', montoCentimos: 150_000, medioHabitual: 'transferencia', porFaltaCentimos: null });
    expect(textoDeAcuerdo(acuerdo)).toBe('S/ 350.00 cada semana · Yape');
  });
  it('el descuento por cada falta es opcional y no puede pasar de lo que gana', () => {
    const conFalta = acuerdoInicial({ ...acuerdo, porFaltaCentimos: 5_000 });
    expect(conFalta.porFalta).toBe(5_000);
    expect(argumentosDeAcuerdo('rosa', conFalta).porFaltaCentimos).toBe(5_000);
    expect(argumentosDeAcuerdo('rosa', { ...conFalta, porFalta: c(0) }).porFaltaCentimos).toBeNull();
    expect(validarPorFalta(conFalta)).toBeUndefined();
    expect(validarPorFalta({ ...conFalta, porFalta: null })).toBeUndefined();
    expect(validarPorFalta({ ...conFalta, porFalta: c(35_001) })).toMatch(/más de lo que gana/);
  });
});

describe('la cuenta de un pago', () => {
  it('lo que se abre al tocar a alguien viene de la propuesta: listo para «Marcar pagado»', () => {
    const p = porHacerDeFila(fila(), HOY)!;
    expect(p).toMatchObject({ colaboradorId: 'rosa', periodo: semana, pendienteId: null, corrigeA: null });
    expect(p.inicial).toMatchObject({ base: 35_000, extras: [], descuentos: [], fecha: HOY, medio: 'yape', operacion: '' });
    expect(p.inicial.adelantos).toEqual([{ adelantoId: '0004', codigo: 'ADE-2026-0004', disponibleCentimos: 10_000, monto: 10_000, pausado: false }]);
    expect(totalesDelFormulario(p.inicial)).toEqual({ leToca: 35_000, extras: 0, descuentos: 10_000, aPagar: 25_000 });
    expect(validarPago(p.inicial, HOY)).toEqual({});
    expect(argumentosDePreparar(p, p.inicial)).toEqual({ colaboradorId: 'rosa', desde: semana.desde, hasta: semana.hasta, baseCentimos: 35_000, conceptos: [{ clase: 'adelanto', adelantoId: '0004', montoCentimos: 10_000 }] });
    expect(porHacerDeFila(fila({ situacion: 'pagado' }), HOY)).toBeNull();
    expect(porHacerDeFila(fila({ situacion: 'sin_acuerdo', acuerdo: null, periodo: null, propuesta: null }), HOY)).toBeNull();
  });
  it('período incompleto (cambió cada cuánto se le paga): «le toca» queda vacío, sin adelantos tomados, hasta que alguien escriba el monto', () => {
    const recortada = fila({ periodoRecortado: true, propuesta: null, periodo: { desde: '2026-12-16', hasta: '2026-12-20' }, adelantos: [debe('0004', 10_000, 0)] });
    expect(faltaElMonto(recortada)).toBe(true);
    expect(aPagarDeFila(recortada)).toBeNull();
    const p = porHacerDeFila(recortada, HOY)!;
    expect(p.periodoIncompleto).toEqual({ acuerdoCentimos: 35_000, cada: 'semanal' });
    expect(p.inicial.base).toBeNull();
    expect(p.inicial.adelantos.map((a) => a.monto)).toEqual([null]);
    expect(validarPago(p.inicial, HOY)).not.toEqual({});
    // Escrito el monto, viaja ese y no el del acuerdo.
    expect(argumentosDePreparar(p, { ...p.inicial, base: c(12_000) })).toMatchObject({ desde: '2026-12-16', hasta: '2026-12-20', baseCentimos: 12_000, conceptos: [] });
    // Con el pago ya preparado deja de faltar; una fila normal nunca lo marca.
    expect(faltaElMonto(fila({ periodoRecortado: true, propuesta: null, pago: pago({ aPagarCentimos: 12_000 }) }))).toBe(false);
    expect(faltaElMonto(fila())).toBe(false);
    expect(porHacerDeFila(fila(), HOY)!.periodoIncompleto).toBeNull();
  });
  it('un adelanto que no entra queda sin monto y no viaja', () => {
    const p = porHacerDeFila(fila({ adelantos: [debe('0004', 10_000, 10_000), debe('0005', 3_000, 0)] }), HOY)!;
    expect(p.inicial.adelantos.map((a) => a.monto)).toEqual([10_000, null]);
    expect(argumentosDePreparar(p, p.inicial).conceptos).toHaveLength(1);
  });
  it('un pago guardado se abre con su cuenta; lo ya descontado vuelve a estar disponible para cambiarlo', () => {
    const guardado = pago({ nota: 'Semana corta', conceptos: [concepto({ tipo: 'extra', clase: 'bono', montoCentimos: 5_000, descripcion: 'Feria' }), concepto({ clase: 'adelanto', montoCentimos: 6_000, adelantoId: '0004', adelantoCodigo: 'ADE-2026-0004', adelantoSaldoCentimos: 4_000 }), concepto({})] });
    const p = porHacerDeFila(fila({ pago: guardado, propuesta: null, adelantos: [debe('0004', 4_000, 0), debe('0005', 3_000, 0)] }), HOY)!;
    expect(p.pendienteId).toBe('p1');
    expect(p.inicial.extras.map((l) => [l.clase, l.monto, l.descripcion])).toEqual([['bono', 5_000, 'Feria']]);
    expect(p.inicial.descuentos.map((l) => [l.clase, l.monto])).toEqual([['falta', 1_000]]);
    expect(p.inicial.adelantos).toEqual([{ adelantoId: '0004', codigo: 'ADE-2026-0004', disponibleCentimos: 10_000, monto: 6_000, pausado: false }, { adelantoId: '0005', codigo: 'ADE-2026-0005', disponibleCentimos: 3_000, monto: null, pausado: false }]);
    expect(cuentaSinCambios(p, p.inicial)).toBe(true);
    expect(cuentaSinCambios(p, { ...p.inicial, base: c(30_000) })).toBe(false);
    // Cambiar solo cómo se paga no rehace la cuenta.
    expect(cuentaSinCambios(p, { ...p.inicial, medio: 'efectivo', fecha: '2026-12-18' })).toBe(true);
    expect(argumentosDePreparar(p, { ...p.inicial, base: c(30_000) })).toMatchObject({ baseCentimos: 30_000, nota: 'Semana corta', reemplazaA: 'p1' });
  });
  it('corregir: el anulado se abre lleno, con su fecha y medio, enlazado al que corrige', () => {
    const anulado = pago({ id: 'viejo', estado: 'anulado', codigo: 'PP-2026-0003', pagadoEl: '2026-12-13', medioDePago: 'plin', numeroDeOperacion: '991', conceptos: [concepto({ clase: 'adelanto', montoCentimos: 6_000, adelantoId: '0004', adelantoCodigo: 'ADE-2026-0004', adelantoSaldoCentimos: 10_000 })] });
    const p = porHacerDePago(anulado, HOY);
    expect(p).toMatchObject({ pendienteId: null, corrigeA: 'viejo', periodo: semana });
    expect(p.inicial).toMatchObject({ fecha: '2026-12-13', medio: 'plin', operacion: '991' });
    expect(p.inicial.adelantos).toEqual([{ adelantoId: '0004', codigo: 'ADE-2026-0004', disponibleCentimos: 10_000, monto: 6_000, pausado: false }]);
    expect(argumentosDePreparar(p, p.inicial).reemplazaA).toBe('viejo');
    expect(cuentaSinCambios(p, p.inicial)).toBe(false);
  });
  it('valida: monto, líneas sin monto, adelanto de más, total negativo y fecha futura', () => {
    const base = porHacerDeFila(fila(), HOY)!.inicial;
    expect(validarPago({ ...base, base: null }, HOY).base).toBeTruthy();
    expect(validarPago({ ...base, extras: [lineaNueva('bono')] }, HOY).lineas).toMatch(/monto/);
    expect(validarPago({ ...base, adelantos: [{ ...base.adelantos[0]!, monto: c(10_001) }] }, HOY).adelantos).toMatch(/más de lo que debe/);
    expect(validarPago({ ...base, descuentos: [{ ...lineaNueva('otro_descuento'), monto: c(30_000) }] }, HOY).total).toMatch(/superan/);
    expect(validarPago({ ...base, fecha: '2026-12-20' }, HOY).fecha).toMatch(/futura/);
    expect(validarPago({ ...base, fecha: '' }, HOY).fecha).toBeTruthy();
  });
  it('un adelanto en pausa se ve marcado y la falta sugerida solo viaja si no hay un pago guardado', () => {
    const sugerida = { faltas: 2, montoCentimos: 10_000 };
    const p = porHacerDeFila(fila({ faltaSugerida: sugerida, adelantos: [{ ...debe('0004', 10_000, 0), pausado: true }] }), HOY)!;
    expect(p.inicial.adelantos).toEqual([{ adelantoId: '0004', codigo: 'ADE-2026-0004', disponibleCentimos: 10_000, monto: null, pausado: true }]);
    expect(p).toMatchObject({ faltaSugerida: sugerida, suelto: false });
    expect(porHacerDeFila(fila({ faltaSugerida: sugerida, pago: pago(), propuesta: null }), HOY)!.faltaSugerida).toBeNull();
  });
  it('un pago suelto: pide el motivo, viaja como suelto y su cuenta dice «Monto del pago»', () => {
    const suelto = pago({ id: 'viejo', estado: 'anulado', tipo: 'suelto', nota: 'Movilidad a Lima', pagadoEl: '2026-12-13', medioDePago: 'efectivo', conceptos: [] });
    const p = porHacerDePago(suelto, HOY);
    expect(p).toMatchObject({ suelto: true, faltaSugerida: null });
    expect(argumentosDePreparar(p, p.inicial)).toMatchObject({ tipo: 'suelto', nota: 'Movilidad a Lima' });
    expect(validarPago(p.inicial, HOY, true)).toEqual({});
    expect(validarPago({ ...p.inicial, nota: '  ' }, HOY, true).nota).toMatch(/por qué/);
    expect(validarPago({ ...p.inicial, nota: '' }, HOY).nota).toBeUndefined();
    expect(filasDeLaCuenta(suelto)[0]).toEqual({ concepto: 'Monto del pago', monto: 'S/ 350.00' });
  });
  it('pagar: la operación solo viaja si no fue en efectivo', () => {
    expect(argumentosDePagar('p1', { fecha: HOY, medio: 'yape', operacion: ' 00123 ' })).toEqual({ id: 'p1', fecha: HOY, medioDePago: 'yape', numeroDeOperacion: '00123' });
    expect(argumentosDePagar('p1', { fecha: HOY, medio: 'efectivo', operacion: '00123' })).toEqual({ id: 'p1', fecha: HOY, medioDePago: 'efectivo' });
  });
});

describe('constancia, historial y adelantos', () => {
  it('la cuenta renglón por renglón y lo que queda por descontar', () => {
    const p = pago({ conceptos: [concepto({ tipo: 'extra', clase: 'otro_extra', montoCentimos: 2_000, descripcion: 'Feria' }), concepto({ clase: 'adelanto', montoCentimos: 6_000, adelantoId: 'a', adelantoCodigo: 'ADE-2026-0004', adelantoSaldoCentimos: 4_000 }), concepto({ clase: 'adelanto', montoCentimos: 500, adelantoId: 'b', adelantoCodigo: 'ADE-2026-0005', adelantoSaldoCentimos: 0 })] });
    expect(filasDeLaCuenta(p)).toEqual([
      { concepto: 'Le toca por el período', monto: 'S/ 350.00' },
      { concepto: 'Otro extra: Feria', monto: '+ S/ 20.00' },
      { concepto: 'Adelanto ADE-2026-0004', monto: '− S/ 60.00' },
      { concepto: 'Adelanto ADE-2026-0005', monto: '− S/ 5.00' },
    ]);
    expect(quedaPorDescontar(p)).toBe(4_000);
  });
  it('el mes como rango de días', () => {
    expect(rangoDeMes('2026-12')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
    expect(rangoDeMes('2028-02')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' });
    expect(rangoDeMes('')).toBeNull();
  });
  it('cuotas aproximadas y el resumen del paso «Adelantos anteriores»', () => {
    expect(pagosAproximados(c(60_000), c(15_000))).toBe('≈ 4 pagos');
    expect(pagosAproximados(c(60_000), c(25_000))).toBe('≈ 3 pagos');
    expect(pagosAproximados(c(60_000), c(60_000))).toBe('≈ 1 pago');
    expect(pagosAproximados(c(60_000), null)).toBe('');
    expect(pagosAproximados(c(1_000), c(2_000))).toBe('');
    const items = [{ id: 'a', saldoCentimos: 10_000 }, { id: 'b', saldoCentimos: 4_000 }, { id: 'c', saldoCentimos: 1_000 }];
    expect(resumenDeAnteriores(items, new Set())).toEqual({ deben: 0, debenCentimos: 0, descontados: 3, descontadosCentimos: 15_000 });
    expect(resumenDeAnteriores(items, new Set(['a']))).toEqual({ deben: 1, debenCentimos: 10_000, descontados: 2, descontadosCentimos: 5_000 });
  });
});
