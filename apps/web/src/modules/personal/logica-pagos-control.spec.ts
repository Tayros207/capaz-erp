import { describe, expect, it } from 'vitest';
import type { AcuerdoDePagoDto, Centimos, DescuentoPropuestoDto, FilaDePagoDto, PagoAlPersonalDto } from '@capaz/shared';
import { totalesDelFormulario } from './logica-pagos.ts';
import {
  argumentosDeCuota, argumentosDeDevolucion, argumentosDeSuelto, avisoDePeriodoIncompleto, conFaltaSugerida, correrMes, csvDeResumen, cuotaInicial, devolucionInicial, enPausa, idsElegibles, insigniaDeAdelanto, mesDe, nombreDeMes, nombreDelCsvDeResumen,
  porHacerDeSuelto, rangoDelMes, resultadoDeVarios, resumenVacio, sePuedeAjustar, sePuedeElegir, sueltoInicial, textoDeCuota, textoDeFaltaSugerida, textoDelPago, textoDePagarAVarios, totalDeElegidos,
  validarCuota, validarDevolucion, validarSuelto, yaDescuentaFaltas,
} from './logica-pagos-control.ts';

const c = (n: number) => n as Centimos;
const HOY = '2026-12-19';
const semana = { desde: '2026-12-14', hasta: '2026-12-20' };
const acuerdo: AcuerdoDePagoDto = { id: 'ac', colaboradorId: 'rosa', periodo: 'semanal', montoCentimos: 35_000, medioHabitual: 'yape', porFaltaCentimos: 5_000, vigenteDesde: '2026-12-01', vigente: true, creadoEn: '2026-12-01T10:00:00.000Z' };
const debe = (adelantoId: string, saldoCentimos: number, montoCentimos: number): DescuentoPropuestoDto => ({ adelantoId, codigo: `ADE-2026-${adelantoId}`, fecha: '2026-12-10', saldoCentimos, cuotaCentimos: null, montoCentimos, pausado: false });
const pago = (extra: Partial<PagoAlPersonalDto> = {}): PagoAlPersonalDto => ({
  id: 'p1', codigo: null, colaboradorId: 'rosa', colaboradorNombre: 'Rosa Mamani', colaboradorDocumento: 'DNI 45871236', periodoDesde: semana.desde, periodoHasta: semana.hasta, baseCentimos: 35_000, extrasCentimos: 0,
  descuentosCentimos: 0, aPagarCentimos: 35_000, estado: 'pendiente', pagadoEl: null, medioDePago: null, numeroDeOperacion: null, pagadoPor: null, pagadoEn: null, nota: null, tipo: 'periodo', tieneComprobante: false, reemplazaA: null, anuladoEn: null, anuladoPor: null,
  motivoAnulacion: null, creadoPor: 'u', creadoEn: '2026-12-19T10:00:00.000Z', conceptos: [], ...extra,
});
const fila = (extra: Partial<FilaDePagoDto> = {}): FilaDePagoDto => ({
  colaboradorId: 'rosa', colaboradorNombre: 'Rosa Mamani', cargo: 'Prensista', acuerdo, periodo: semana, situacion: 'por_pagar', pago: null,
  propuesta: { baseCentimos: 35_000, descuentos: [debe('0004', 10_000, 10_000)], aPagarCentimos: 25_000 }, adelantos: [debe('0004', 10_000, 10_000)], asistencia: null, faltaSugerida: null, periodoRecortado: false, ...extra,
});

describe('pagar a varios', () => {
  const filas = [
    fila(),
    fila({ colaboradorId: 'luis', situacion: 'atrasado', propuesta: null, pago: pago({ aPagarCentimos: 40_000 }) }),
    fila({ colaboradorId: 'ana', situacion: 'pagado', pago: pago({ estado: 'pagado' }), propuesta: null }),
    fila({ colaboradorId: 'beto', situacion: 'sin_acuerdo', acuerdo: null, periodo: null, propuesta: null }),
    fila({ colaboradorId: 'cira', propuesta: null }),
  ];
  it('solo se elige a quien le toca y ya tiene la cuenta hecha', () => {
    expect(filas.map(sePuedeElegir)).toEqual([true, true, false, false, false]);
    expect(idsElegibles(filas)).toEqual(['rosa', 'luis']);
  });
  it('un período incompleto no entra en «pagar a varios» hasta que tenga su monto escrito', () => {
    const corto = { desde: '2026-12-16', hasta: '2026-12-20' };
    const sinMonto = fila({ colaboradorId: 'dora', periodoRecortado: true, propuesta: null, periodo: corto });
    expect(sePuedeElegir(sinMonto)).toBe(false);
    expect(idsElegibles([...filas, sinMonto])).toEqual(['rosa', 'luis']);
    expect(totalDeElegidos([...filas, sinMonto], new Set(['rosa', 'dora']))).toEqual({ personas: 1, totalCentimos: 25_000 });
    expect(sePuedeElegir(fila({ colaboradorId: 'dora', periodoRecortado: true, propuesta: null, periodo: corto, pago: pago({ aPagarCentimos: 12_000 }) }))).toBe(true);
  });
  it('el aviso de período incompleto dice qué días son y recuerda el acuerdo solo como referencia', () => {
    const periodo = { desde: '2026-12-16', hasta: '2026-12-20' };
    expect(avisoDePeriodoIncompleto({ periodo, periodoIncompleto: { acuerdoCentimos: 35_000, cada: 'semanal' } })).toBe(`Período incompleto (del 16 al 20 dic): escribe cuánto le toca por esos días. Su acuerdo es S/ 350.00 ${'cada semana'}, pero este período no está completo.`);
    expect(avisoDePeriodoIncompleto({ periodo, periodoIncompleto: { acuerdoCentimos: null, cada: null } })).toBe('Período incompleto (del 16 al 20 dic): escribe cuánto le toca por esos días.');
    expect(avisoDePeriodoIncompleto({ periodo, periodoIncompleto: null })).toBeNull();
    expect(avisoDePeriodoIncompleto({ periodo })).toBeNull();
  });
  it('suma lo de los elegidos y deja fuera a quien no se puede pagar', () => {
    expect(totalDeElegidos(filas, new Set(['rosa', 'luis', 'ana']))).toEqual({ personas: 2, totalCentimos: 65_000 });
    expect(totalDeElegidos(filas, new Set())).toEqual({ personas: 0, totalCentimos: 0 });
    expect(textoDePagarAVarios({ personas: 2, totalCentimos: 65_000 })).toBe('Pagar a 2 · S/ 650.00');
    expect(textoDePagarAVarios({ personas: 0, totalCentimos: 0 })).toBe('Elige a quién pagar');
  });
  it('al terminar dice a cuántos se pagó y cuántos egresos quedaron por aprobar', () => {
    expect(resultadoDeVarios({ pagos: [{ aPagarCentimos: 25_000 }, { aPagarCentimos: 40_000 }], totalCentimos: 65_000 })).toEqual({
      titulo: 'Se pagó a 2 personas', total: 'S/ 650.00', detalle: 'En Dinero quedaron 2 egresos por aprobar, para que tu caja cuadre.',
    });
    expect(resultadoDeVarios({ pagos: [{ aPagarCentimos: 25_000 }, { aPagarCentimos: 0 }], totalCentimos: 25_000 }).detalle).toMatch(/quedó 1 egreso/);
    expect(resultadoDeVarios({ pagos: [{ aPagarCentimos: 0 }], totalCentimos: 0 })).toEqual({ titulo: 'Se pagó a 1 persona', total: 'S/ 0.00', detalle: 'No salió dinero: todo se fue en adelantos.' });
  });
});

describe('pago suelto', () => {
  it('pide persona, motivo y monto, y no admite fecha futura', () => {
    expect(validarSuelto(sueltoInicial(HOY), HOY)).toEqual({ colaboradorId: expect.any(String), motivo: expect.any(String), monto: expect.any(String) });
    const lleno = { ...sueltoInicial(HOY), colaboradorId: 'rosa', motivo: ' Movilidad a Lima ', monto: c(8_000) };
    expect(validarSuelto(lleno, HOY)).toEqual({});
    expect(validarSuelto({ ...lleno, fecha: '2026-12-20' }, HOY).fecha).toMatch(/futura/);
    expect(validarSuelto({ ...lleno, fecha: '' }, HOY).fecha).toBeTruthy();
    expect(validarSuelto({ ...lleno, motivo: 'x'.repeat(301) }, HOY).motivo).toMatch(/300/);
    expect(validarSuelto({ ...lleno, monto: c(0) }, HOY).monto).toBeTruthy();
    expect(argumentosDeSuelto(lleno)).toEqual({ colaboradorId: 'rosa', desde: HOY, hasta: HOY, baseCentimos: 8_000, conceptos: [], nota: 'Movilidad a Lima', tipo: 'suelto' });
  });
  it('uno guardado para después se abre con su cuenta y los adelantos de la persona', () => {
    const guardado = pago({ id: 's1', tipo: 'suelto', nota: 'Movilidad', periodoDesde: '2026-12-17', periodoHasta: '2026-12-17', baseCentimos: 8_000, aPagarCentimos: 8_000 });
    const p = porHacerDeSuelto(guardado, fila(), HOY);
    expect(p).toMatchObject({ colaboradorId: 'rosa', pendienteId: 's1', corrigeA: null, suelto: true, faltaSugerida: null, asistencia: null, periodo: { desde: '2026-12-17', hasta: '2026-12-17' } });
    expect(p.inicial).toMatchObject({ base: 8_000, nota: 'Movilidad', fecha: HOY, medio: 'yape', operacion: '' });
    expect(p.inicial.adelantos.map((a) => [a.adelantoId, a.monto])).toEqual([['0004', null]]);
    // Sin su fila (ya no está en la lista): efectivo y sin adelantos que ofrecer.
    expect(porHacerDeSuelto(guardado, null, HOY).inicial).toMatchObject({ medio: 'efectivo', adelantos: [] });
    expect(textoDelPago(guardado)).toBe('Pago suelto');
    expect(textoDelPago(pago())).toBe('Del 14 al 20 dic');
  });
});

describe('descuento sugerido por faltas', () => {
  it('se agrega una sola vez y nunca solo', () => {
    const sugerida = { faltas: 2, montoCentimos: 10_000 };
    const inicial = porHacerDeSuelto(pago(), null, HOY).inicial;
    expect(textoDeFaltaSugerida(sugerida)).toBe('Descontar 2 faltas · S/ 100.00');
    expect(textoDeFaltaSugerida({ faltas: 1, montoCentimos: 5_000 })).toBe('Descontar 1 falta · S/ 50.00');
    expect(yaDescuentaFaltas(inicial)).toBe(false);
    const con = conFaltaSugerida(inicial, sugerida);
    expect(con.descuentos.map((l) => [l.clase, l.monto])).toEqual([['falta', 10_000]]);
    expect(totalesDelFormulario(con)).toMatchObject({ descuentos: 10_000, aPagar: 25_000 });
    expect(yaDescuentaFaltas(con)).toBe(true);
    expect(conFaltaSugerida(con, sugerida)).toBe(con);
  });
});

describe('ajustes de un adelanto', () => {
  it('la cuota: todo en el siguiente pago o un monto que no pase del adelanto', () => {
    expect(textoDeCuota({ cuotaCentimos: null })).toBe('Todo en el siguiente pago');
    expect(textoDeCuota({ cuotaCentimos: 5_000 })).toBe('S/ 50.00 por pago');
    expect(cuotaInicial({ cuotaCentimos: null })).toEqual({ todo: true, cuota: null });
    expect(cuotaInicial({ cuotaCentimos: 5_000 })).toEqual({ todo: false, cuota: 5_000 });
    expect(validarCuota({ todo: true, cuota: null }, 20_000)).toBeUndefined();
    expect(validarCuota({ todo: false, cuota: null }, 20_000)).toMatch(/cuánto/);
    expect(validarCuota({ todo: false, cuota: c(20_001) }, 20_000)).toMatch(/mayor que el adelanto/);
    expect(validarCuota({ todo: false, cuota: c(20_000) }, 20_000)).toBeUndefined();
    expect(argumentosDeCuota('a1', { todo: false, cuota: c(5_000) })).toEqual({ id: 'a1', cuotaCentimos: 5_000 });
    expect(argumentosDeCuota('a1', { todo: true, cuota: c(5_000) })).toEqual({ id: 'a1', cuotaCentimos: null });
  });
  it('solo se ajusta uno vivo, confirmado y con saldo', () => {
    expect(sePuedeAjustar({ estado: 'registrado', situacion: 'descontando', saldoCentimos: 5_000 })).toBe(true);
    expect(sePuedeAjustar({ estado: 'registrado', situacion: 'por_confirmar', saldoCentimos: 5_000 })).toBe(false);
    expect(sePuedeAjustar({ estado: 'registrado', situacion: 'saldado', saldoCentimos: 0 })).toBe(false);
    expect(sePuedeAjustar({ estado: 'anulado', situacion: 'descontando', saldoCentimos: 5_000 })).toBe(false);
  });
  it('en las listas, «En pausa» manda sobre la situación mientras deba algo', () => {
    const a = { pausado: true, estado: 'registrado', saldoCentimos: 3_000, situacion: 'por_descontar' } as const;
    expect(insigniaDeAdelanto(a)).toEqual({ tono: 'neutro', texto: 'En pausa' });
    expect(insigniaDeAdelanto({ ...a, pausado: false })).toEqual({ tono: 'aviso', texto: 'Por descontar' });
    expect(enPausa({ ...a, situacion: 'por_confirmar' })).toBe(false);
    expect(enPausa({ ...a, saldoCentimos: 0, situacion: 'descontado' })).toBe(false);
    expect(enPausa({ ...a, estado: 'anulado' })).toBe(false);
  });
  it('la devolución: hasta lo que falta descontar, entre el día del adelanto y hoy', () => {
    const adelanto = { saldoCentimos: 12_000, fecha: '2026-12-10' };
    const inicial = devolucionInicial(adelanto, HOY);
    expect(inicial).toEqual({ monto: 12_000, fecha: HOY, medio: 'efectivo', nota: '' });
    expect(validarDevolucion(inicial, adelanto, HOY)).toEqual({});
    expect(validarDevolucion({ ...inicial, monto: c(12_001) }, adelanto, HOY).monto).toBe('Solo le falta descontar S/ 120.00.');
    expect(validarDevolucion({ ...inicial, monto: null }, adelanto, HOY).monto).toBeTruthy();
    expect(validarDevolucion({ ...inicial, fecha: '2026-12-20' }, adelanto, HOY).fecha).toMatch(/futura/);
    expect(validarDevolucion({ ...inicial, fecha: '2026-12-09' }, adelanto, HOY).fecha).toMatch(/anterior/);
    expect(validarDevolucion({ ...inicial, fecha: '' }, adelanto, HOY).fecha).toBeTruthy();
    expect(argumentosDeDevolucion('a1', inicial)).toEqual({ adelantoId: 'a1', montoCentimos: 12_000, fecha: HOY, medioDePago: 'efectivo' });
    expect(argumentosDeDevolucion('a1', { ...inicial, medio: 'yape', nota: ' Lo trajo en la tarde ' })).toMatchObject({ medioDePago: 'yape', nota: 'Lo trajo en la tarde' });
  });
});

describe('resumen del mes', () => {
  it('los meses: nombre, rango y saltos de año', () => {
    expect(mesDe(HOY)).toBe('2026-12');
    expect(correrMes('2026-12', 1)).toBe('2027-01');
    expect(correrMes('2026-01', -1)).toBe('2025-12');
    expect(correrMes('2026-06', -18)).toBe('2024-12');
    expect(nombreDeMes('2026-12')).toBe('Diciembre 2026');
    expect(rangoDelMes('2026-12')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
    expect(rangoDelMes('2028-02')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' });
    expect(nombreDelCsvDeResumen('2026-12')).toBe('pagos-al-personal-2026-12.csv');
  });
  it('la hoja para el contador: una fila por pago, lista para Excel', () => {
    const csv = csvDeResumen({
      filas: [
        pago({ codigo: 'PP-2026-0007', estado: 'pagado', pagadoEl: '2026-12-19', medioDePago: 'yape', numeroDeOperacion: '00123', extrasCentimos: 2_050, descuentosCentimos: 10_000, aPagarCentimos: 27_050 }),
        pago({ codigo: 'PP-2026-0008', estado: 'pagado', pagadoEl: '2026-12-19', medioDePago: 'efectivo', tipo: 'suelto', nota: 'Movilidad, ida y "vuelta"', colaboradorNombre: '=SUMA(A1)', colaboradorDocumento: null, baseCentimos: 8_005, aPagarCentimos: 8_005 }),
      ],
    });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lineas = csv.slice(1).split('\r\n');
    expect(lineas).toHaveLength(4);
    expect(lineas[3]).toBe('');
    expect(lineas[0]).toBe('Código,Fecha de pago,Persona,Documento,Tipo,Período,Le toca,Extras,Descuentos,Entregado,Medio,N.º de operación');
    expect(lineas[1]).toBe('PP-2026-0007,2026-12-19,Rosa Mamani,DNI 45871236,Período,2026-12-14 al 2026-12-20,350.00,20.50,100.00,270.50,Yape,00123');
    // Las comas y comillas van entre comillas; lo que parece fórmula se neutraliza.
    expect(lineas[2]).toBe(`PP-2026-0008,2026-12-19,'=SUMA(A1),,Pago suelto,"Movilidad, ida y ""vuelta""",80.05,0.00,0.00,80.05,Efectivo,`);
    expect(csvDeResumen({ filas: [] })).toBe(`\uFEFF${lineas[0]}\r\n`);
  });
  it('sabe cuándo no hubo nada en el mes', () => {
    const nada = { pagos: { cantidad: 0, baseCentimos: 0, extrasCentimos: 0, descuentosCentimos: 0, entregadoCentimos: 0 }, adelantos: { cantidad: 0, totalCentimos: 0 }, devoluciones: { cantidad: 0, totalCentimos: 0 } };
    expect(resumenVacio(nada)).toBe(true);
    expect(resumenVacio({ ...nada, adelantos: { cantidad: 1, totalCentimos: 5_000 } })).toBe(false);
  });
});
