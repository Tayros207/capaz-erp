import { describe, expect, it } from 'vitest';
import { salidaDePendientesSchema, type Completitud, type Tope } from '@capaz/shared';
import { tarjetasDeTributos, type EntradaDeAvisos } from './tributos-pendientes.js';

const RUC_EN_1 = '20600000001';
const completo: Completitud = { completo: true, ventasAnotadas: 3, comprasAnotadas: 0, pedidosSinComprobante: 0, sinComprobanteCentimos: 0, falta: [] };
const tope = (usadoPorcentaje: number, topeCentimos = 100_000_00): Tope => ({ topeCentimos, usadoPorcentaje, quedaCentimos: topeCentimos - (topeCentimos * usadoPorcentaje) / 100 });
const sinTopes = { topeDeIngresos: null, topeDeCompras: null, tope300Uit: null, mesesSinVentas: [] };
const avisar = (e: Partial<EntradaDeAvisos> = {}) => {
  const tarjetas = tarjetasDeTributos({ hoy: '2026-12-13', ruc: RUC_EN_1, regimen: 'rmt', anterior: completo, actual: completo, acumulado: sinTopes, boletas: null, comprasPorVencer: [], pagosEnEfectivo: [], detracciones: [], ...e });
  // Lo que sale tiene que pasar el contrato del panel: si no, «Mi día» se queda sin todo el módulo.
  salidaDePendientesSchema.parse({ fecha: e.hoy ?? '2026-12-13', tarjetas, anotaciones: [], total: tarjetas.length });
  return tarjetas;
};

describe('el vencimiento', () => {
  it('a 5 días avisa con la fecha de la tabla para un RUC terminado en 1, y dice cuándo va el SIRE', () => {
    const [t, ...otras] = avisar();
    expect(otras).toEqual([]);
    expect(t).toMatchObject({ grupo: 'tributo', urgencia: 'pronto', fecha: '2026-12-17', titulo: 'Tu declaración de noviembre vence en 5 días', entidad: { tipo: 'tributo', id: 'mes:2026-11' }, acciones: [] });
    expect(t!.detalle).toBe('Hasta el 18/12/2026. El SIRE (registros de ventas y compras) vence en 4 días: 17/12/2026.');
  });

  it('el día del SIRE sale en «Hoy»; el de la declaración también; antes de 7 días y después de vencer, nada', () => {
    expect(avisar({ hoy: '2026-12-17' })[0]).toMatchObject({ urgencia: 'hoy', titulo: 'Tu declaración de noviembre vence mañana' });
    expect(avisar({ hoy: '2026-12-18' })[0]).toMatchObject({ urgencia: 'hoy', fecha: '2026-12-18' });
    expect(avisar({ hoy: '2026-12-10' })).toEqual([]);
    expect(avisar({ hoy: '2026-12-19' })).toEqual([]);
  });

  it('en enero avisa lo de diciembre del año anterior', () => {
    expect(avisar({ hoy: '2027-01-14' })[0]).toMatchObject({ titulo: 'Tu declaración de diciembre vence en 5 días', fecha: '2027-01-18' });
  });

  it('en el Nuevo RUS es la cuota y no hay SIRE', () => {
    expect(avisar({ regimen: 'nrus' })[0]).toMatchObject({ titulo: 'Tu cuota del Nuevo RUS de noviembre vence en 5 días', detalle: 'Hasta el 18/12/2026.', fecha: '2026-12-18' });
  });
});

describe('lo que falta para avisar', () => {
  it('sin el cronograma de 2027 lo dice, una sola vez', () => {
    for (const hoy of ['2027-01-05', '2027-02-10', '2027-03-10']) {
      expect(avisar({ hoy }).filter((t) => t.titulo === 'Falta cargar el cronograma 2027 de SUNAT'), hoy).toHaveLength(1);
    }
    expect(avisar()).toHaveLength(1);
  });

  it('sin RUC lleva a los datos de la empresa', () => {
    expect(avisar({ ruc: null })).toMatchObject([{ titulo: 'Falta el RUC de tu empresa', entidad: { tipo: 'tributo', id: 'empresa' } }]);
  });
});

describe('las ventas sin comprobante', () => {
  const faltan: Completitud = { ...completo, completo: false, pedidosSinComprobante: 2, sinComprobanteCentimos: 23_600 };
  const vacio: Completitud = { ...completo, completo: false, ventasAnotadas: 0 };
  const deVentas = (e: Partial<EntradaDeAvisos>) => avisar(e).filter((t) => t.clave.startsWith('tributo:ventas'));

  it('del mes por declarar, con su vencimiento; del mes en curso, como aviso', () => {
    expect(deVentas({ anterior: faltan, actual: faltan })).toMatchObject([
      { titulo: 'Faltan 2 pedidos de noviembre sin comprobante', urgencia: 'pronto', fecha: '2026-12-18', montoCentimos: 23_600, entidad: { id: 'ventas:2026-11' } },
      { titulo: 'Faltan 2 pedidos de diciembre sin comprobante', urgencia: 'info', fecha: null, entidad: { id: 'ventas:2026-12' } },
    ]);
  });

  it('un mes ya vencido no se recuerda; un mes en curso sin ventas tampoco', () => {
    expect(deVentas({ hoy: '2026-12-23', anterior: faltan, actual: vacio })).toEqual([]);
    expect(deVentas({ anterior: vacio })).toMatchObject([{ titulo: 'No hay ventas anotadas en noviembre' }]);
  });
});

describe('los topes', () => {
  const deTopes = (acumulado: Partial<EntradaDeAvisos['acumulado']>, extra: Partial<EntradaDeAvisos> = {}) => avisar({ hoy: '2026-12-23', acumulado: { ...sinTopes, ...acumulado }, ...extra }).map((t) => t.titulo);

  it('avisa desde el 80 % del tope del régimen', () => {
    expect(deTopes({ topeDeIngresos: tope(79) })).toEqual([]);
    expect(deTopes({ topeDeIngresos: tope(80) })).toEqual(['Llevas 80 % del tope de tu régimen']);
    expect(deTopes({ topeDeIngresos: tope(101), topeDeCompras: tope(90) })).toEqual(['Pasaste el tope de ventas de tu régimen', 'Llevas 90 % del tope de compras de tu régimen']);
  });

  it('al pasar 300 UIT dice que la renta ya no es 1 %; con meses sin ventas, que puede ser más', () => {
    expect(deTopes({ tope300Uit: tope(101) })).toEqual(['Pasaste 300 UIT: tu renta ya no es 1 %']);
    expect(avisar({ hoy: '2026-12-23', acumulado: { ...sinTopes, tope300Uit: tope(85), mesesSinVentas: ['2026-01'] } })[0]!.detalle).toContain('Puede ser más');
  });

  it('las boletas, desde el 80 % del tope del 6 %', () => {
    const boletas = (usadoPorcentaje: number | null) => ({ sustentan: { cantidad: 1, totalCentimos: 9_000 }, topeCentimos: 10_000, usadoPorcentaje });
    expect(deTopes({}, { boletas: boletas(90) })).toEqual(['Boletas de compra: usaste 90 % del tope del 6 %']);
    expect([...deTopes({}, { boletas: boletas(79) }), ...deTopes({}, { boletas: boletas(null) })]).toEqual([]);
  });
});

describe('las compras y sus pagos', () => {
  it('cada aviso lleva a donde se resuelve', () => {
    const r = avisar({
      hoy: '2026-12-23',
      comprasPorVencer: [{ mesLimite: '2026-12', cantidad: 2, igvCentimos: 3_600 }, { mesLimite: '2027-01', cantidad: 0, igvCentimos: 0 }],
      pagosEnEfectivo: [{ id: 'm1', anio: 2026, numero: 7, fecha: '2026-12-20', montoCentimos: 200_000, contactoNombre: 'Papelera' }],
      detracciones: [{ id: 'd1', anio: 2026, numero: 3, proveedorNombre: 'Taller Troquel', totalCentimos: 80_000, venceEn: '2026-12-24' }],
    });
    expect(r).toMatchObject([
      { titulo: 'A 2 facturas de compra se les vence el plazo de crédito fiscal', entidad: { tipo: 'tributo', id: 'compras:2026-12' } },
      { titulo: 'Pago de S/ 2,000.00 anotado en efectivo', entidad: { tipo: 'movimiento', id: 'm1', codigo: 'MOV-2026-000007' } },
      { titulo: 'Deposita la detracción antes de pagar a Taller Troquel', urgencia: 'manana', entidad: { tipo: 'deuda', id: 'd1', codigo: 'CXP-2026-0003' } },
    ]);
  });
});
