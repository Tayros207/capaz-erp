import { describe, expect, it } from 'vitest';
import { alertasFiscales } from './alertas.js';
import { resumirBoletas } from './boletas.js';
import { liquidar } from './liquidacion.js';
import { tasaIgvReducida, topeDeIngresos, uitDe } from './parametros.js';
import { comprobanteDePrueba, documentoDePrueba, RUC_DE_PRUEBA } from './pruebas-de-tributos.js';
import { rangoDelMes, registroDeCompras } from './registros.js';
import { sustentoDeCompra, textoDeSustento } from './sustento.js';

const DICIEMBRE = rangoDelMes('2026-12');
const compra = (c: Parameters<typeof comprobanteDePrueba>[0] = {}) => comprobanteDePrueba({ sentido: 'compra', contactoId: 'p1', ...c });
const boleta = { tipo: '03', serie: 'B001', igvCentimos: 0, baseCentimos: 10_000, totalCentimos: 10_000 } as const;

describe('qué vale una compra según su papel', () => {
  it('la factura, las notas y el recibo de servicios dan crédito y gasto', () => {
    for (const tipo of ['01', '07', '08', '14'] as const) expect(sustentoDeCompra({ tipo, conRucDelComprador: null, proveedorEsNuevoRus: false }).clase).toBe('credito_y_gasto');
  });
  it('la boleta o el ticket del Nuevo RUS con el RUC de la empresa es gasto con tope', () => {
    for (const tipo of ['03', '12'] as const) expect(sustentoDeCompra({ tipo, conRucDelComprador: true, proveedorEsNuevoRus: true })).toEqual({ clase: 'gasto_con_tope', motivo: 'nuevo_rus_con_ruc' });
  });
  it('sin el RUC, sin saberlo o de un proveedor que no es del Nuevo RUS no es deducible, y dice por qué', () => {
    expect(sustentoDeCompra({ tipo: '03', conRucDelComprador: false, proveedorEsNuevoRus: true })).toEqual({ clase: 'no_deducible', motivo: 'sin_ruc' });
    expect(sustentoDeCompra({ tipo: '03', conRucDelComprador: null, proveedorEsNuevoRus: true })).toEqual({ clase: 'no_deducible', motivo: 'ruc_sin_dato' });
    expect(sustentoDeCompra({ tipo: '03', conRucDelComprador: true, proveedorEsNuevoRus: false })).toEqual({ clase: 'no_deducible', motivo: 'no_es_nuevo_rus' });
    expect(sustentoDeCompra({ tipo: '00', conRucDelComprador: true, proveedorEsNuevoRus: true }).clase).toBe('no_deducible');
  });
  it('en RER y en Nuevo RUS la línea dice que el gasto no cambia la renta', () => {
    const s = sustentoDeCompra({ tipo: '03', conRucDelComprador: true, proveedorEsNuevoRus: true });
    expect(textoDeSustento(s, 'rmt')).toBe('No descuenta IGV. Sirve como gasto con tope.');
    expect(textoDeSustento(s, 'rer')).toContain('no cambia la renta');
    expect(textoDeSustento(s, 'nrus')).toContain('ni cambian la cuota');
  });
});

describe('una boleta registrada en Compras', () => {
  it('sale en el registro como boleta y su IGV no se descuenta', () => {
    const filas = registroDeCompras([], [documentoDePrueba({ tipo: '03', serie: 'B001', conRucDelComprador: true, proveedorEsNuevoRus: true }), documentoDePrueba({ id: 'f2', numero: '78' })], new Map(), DICIEMBRE);
    expect(filas.map((f) => [f.tipo, f.conRucDelComprador, f.proveedorEsNuevoRus])).toEqual([['03', true, true], ['01', null, false]]);
    const l = liquidar([], filas, 'rmt');
    expect(l.igvDeComprasCentimos).toBe(900);
    expect(l.igvSinCreditoCentimos).toBe(900);
  });
});

describe('la tasa reducida es la de la fecha del documento', () => {
  it('10.5 % en 2026, 15 % en 2027 y ninguna después', () => {
    expect(tasaIgvReducida('2026-12-31')).toBe(105);
    expect(tasaIgvReducida('2027-01-01')).toBe(150);
    expect(tasaIgvReducida('2028-01-01')).toBeNull();
    expect(tasaIgvReducida('2025-06-01')).toBe(100);
  });
  it('la alerta acepta el 15 % en enero de 2027 y ya no el 10.5 %; en diciembre de 2026 al revés', () => {
    const texto = (fecha: string, igvCentimos: number) => {
      const compras = registroDeCompras([compra({ fechaEmision: fecha, igvCentimos, totalCentimos: 10_000 + igvCentimos })], [], new Map(), rangoDelMes(fecha.slice(0, 7)));
      return alertasFiscales({ ventas: [], compras, pedidos: [], comprobantes: [], movimientos: [], regimen: 'rmt', fiscal: { razonSocial: 'X', ruc: RUC_DE_PRUEBA } }).filter((a) => a.nivel === 'bloqueante').map((a) => a.texto).join();
    };
    expect(texto('2027-01-15', 1_500)).toBe('');
    expect(texto('2027-01-15', 1_050)).toContain('ni el 15 %');
    expect(texto('2026-12-15', 1_050)).toBe('');
    expect(texto('2026-12-15', 1_500)).toContain('ni el 10.5 %');
  });
  it('la boleta sin IGV de un proveedor del Nuevo RUS no es un error de tasa; la de otro proveedor sí se avisa', () => {
    const alertas = (contactoEsNuevoRus: boolean) => alertasFiscales({ ventas: [], compras: registroDeCompras([compra({ ...boleta, contactoEsNuevoRus })], [], new Map(), DICIEMBRE), pedidos: [], comprobantes: [], movimientos: [], regimen: 'rmt', fiscal: { razonSocial: 'X', ruc: RUC_DE_PRUEBA } });
    expect(alertas(true)).toEqual([]);
    expect(alertas(false)).toHaveLength(1);
  });
});

describe('las boletas del año y su tope', () => {
  const registro = (cs: Parameters<typeof comprobanteDePrueba>[0][]) => registroDeCompras(cs.map((c, i) => compra({ id: `c${i}`, numero: String(i + 1), ...c })), [], new Map(), DICIEMBRE);

  it('el tope es 6 % de lo comprado con factura y solo lo usan las que sirven', () => {
    const r = resumirBoletas(registro([{ baseCentimos: 1_000_000, igvCentimos: 180_000, totalCentimos: 1_180_000 }, { ...boleta, conRucDelComprador: true, contactoEsNuevoRus: true }, { ...boleta, conRucDelComprador: false, contactoEsNuevoRus: true }, { ...boleta }]), 2026);
    expect(r).toMatchObject({ cantidad: 3, totalCentimos: 30_000, sustentan: { cantidad: 1, totalCentimos: 10_000 }, topeCentimos: 60_000, quedaCentimos: 50_000, excesoCentimos: 0, usadoPorcentaje: 16, topePorUit: false });
    expect(r.noSustentan).toEqual([{ motivo: 'sin_ruc', cantidad: 1, totalCentimos: 10_000 }, { motivo: 'no_es_nuevo_rus', cantidad: 1, totalCentimos: 10_000 }]);
  });
  it('nunca pasa de 200 UIT, y lo que se pasó se dice', () => {
    const base = 2_000_000_000;
    expect(resumirBoletas(registro([{ baseCentimos: base, igvCentimos: 0, totalCentimos: base }]), 2026)).toMatchObject({ topeCentimos: 110_000_000, topePorUit: true });
    expect(resumirBoletas(registro([{ ...boleta, conRucDelComprador: true, contactoEsNuevoRus: true }]), 2026)).toMatchObject({ topeCentimos: 0, excesoCentimos: 10_000, usadoPorcentaje: 100 });
    expect(resumirBoletas([], 2026)).toMatchObject({ cantidad: 0, usadoPorcentaje: null });
  });
  it('sin la UIT del año usa la última y lo marca', () => {
    expect(uitDe(2026)).toEqual({ centimos: 550_000, anio: 2026, delAnio: true });
    expect(uitDe(2030)).toEqual({ centimos: 550_000, anio: 2026, delAnio: false });
    expect(topeDeIngresos('rmt', 2026)).toBe(935_000_000);
    expect(topeDeIngresos('general', 2026)).toBeNull();
  });
});
