import { describe, expect, it } from 'vitest';
import { dniEsValido, igvEsperado, rucEsValido, type ComprobanteDto, type FacturaDto, type PedidoDeListaDto } from '@capaz/shared';
import { alertasFiscales, huecosDeCorrelativo } from './alertas.ts';
import { armarDeclaracion, hojasDeDeclaracion } from './hojas-de-declaracion.ts';
import { liquidar } from './liquidacion.ts';
import { idsDePosiblesRepetidas, posiblesRepetidas, registroDeCompras, registroDeVentas } from './registros.ts';

const RANGO = { desde: '2026-11-01', hasta: '2026-11-30' };
const RUC_VALIDO = '20100070970';

const comp = (c: Partial<ComprobanteDto>): ComprobanteDto => ({
  id: 'c1', sentido: 'venta', tipo: '01', serie: 'F001', numero: '1', fechaEmision: '2026-11-10', fechaVencimiento: null, contactoId: 'k1', contactoNombre: 'Cliente SAC', contactoDocumentoTipo: 'ruc', contactoDocumentoNumero: RUC_VALIDO,
  baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 0, totalCentimos: 11_800, moneda: 'PEN', tipoCambioMilesimas: null, modificaTipo: null, modificaSerie: null, modificaNumero: null,
  origenTipo: null, origenId: null, conRucDelComprador: null, contactoEsNuevoRus: false, primeroId: 'c1', notas: null, estado: 'vigente', motivoAnulacion: null, anulacion: null, creadoEn: '2026-11-10T10:00:00.000Z', periodo: (c.fechaEmision ?? '2026-11-10').slice(0, 7), ...c,
});
const factura = (c: Partial<FacturaDto>): FacturaDto => ({
  id: 'f1', proveedorId: 'p1', proveedorNombre: 'Papelera', ordenId: null, ordenCodigo: null, tipo: '01', conRucDelComprador: null, proveedorEsNuevoRus: false, serie: 'E001', numero: '77', comprobante: 'E001-77', fecha: '2026-11-05', venceEl: null, moneda: 'PEN',
  subtotalCentimos: 5_000, igvCentimos: 900, totalCentimos: 5_900, notas: null, anuladoEn: null, motivoAnulacion: null, conciliacion: { estado: 'sin_orden' }, creadoEn: '2026-11-05T10:00:00.000Z', ...c,
} as FacturaDto);
const pedido = (c: Partial<PedidoDeListaDto>) => ({ id: 'p-1', codigo: 'PED-1', fecha: '2026-11-05', clienteNombre: 'Cliente SAC', totalCentimos: 11_800, igvCentimos: 1_800, subtotalCentimos: 10_000, ...c }) as PedidoDeListaDto;

describe('catálogos fiscales', () => {
  it('valida el RUC con su dígito verificador y el DNI por su largo', () => {
    expect(rucEsValido(RUC_VALIDO)).toBe(true);
    expect(rucEsValido('20100070971')).toBe(false);
    expect(rucEsValido('12345678901')).toBe(false);
    expect(rucEsValido('2010007097')).toBe(false);
    expect(dniEsValido('45678912')).toBe(true);
    expect(dniEsValido('4567891')).toBe(false);
  });
  it('calcula el IGV esperado al 18 % redondeando al céntimo', () => {
    expect(igvEsperado(10_000)).toBe(1_800);
    expect(igvEsperado(8_475)).toBe(1_526);
  });
});

describe('el periodo de declaración', () => {
  it('una compra de octubre anotada tarde se declara en noviembre y no en octubre', () => {
    const tarde = comp({ id: 'c9', sentido: 'compra', tipo: '01', serie: 'F008', numero: '9', fechaEmision: '2026-10-28', periodo: '2026-11' });
    const normal = comp({ id: 'c8', sentido: 'compra', tipo: '01', serie: 'F008', numero: '8', fechaEmision: '2026-11-03' });
    expect(registroDeCompras([tarde, normal], [], new Map(), RANGO).map((f) => f.numero)).toEqual(['9', '8']);
    expect(registroDeCompras([tarde, normal], [], new Map(), { desde: '2026-10-01', hasta: '2026-10-31' })).toEqual([]);
    expect(registroDeCompras([tarde, normal], [], new Map(), { desde: '2026-12-01', hasta: '2026-12-31' })).toEqual([]);
  });
  it('una factura de Compras que ya está anotada, aunque en otro periodo, no cuenta dos veces', () => {
    const anotada = comp({ id: 'c7', sentido: 'compra', tipo: '01', serie: 'E001', numero: '77', contactoId: 'p1', fechaEmision: '2026-11-05', periodo: '2026-12' });
    expect(registroDeCompras([anotada], [factura({})], new Map(), RANGO)).toEqual([]);
  });
});

describe('la misma factura en Compras y en Comprobantes cuenta una sola vez', () => {
  const compra = (c: Partial<ComprobanteDto>) => comp({ id: 'c5', sentido: 'compra', tipo: '01', serie: 'E001', numero: '77', contactoId: 'p1', contactoNombre: 'Papelera', fechaEmision: '2026-11-05', ...c });
  const filas = (cs: ComprobanteDto[], fs: FacturaDto[] = [factura({})], docs = new Map()) => registroDeCompras(cs, fs, docs, RANGO);

  it('lo que nació de la factura la esconde, aunque los datos se hayan escrito distinto', () => {
    const f = filas([compra({ origenTipo: 'factura_de_proveedor', origenId: 'f1', contactoId: 'otro', serie: 'E01', numero: '9' })]);
    expect(f.map((x) => [x.fuente, x.serie])).toEqual([['comprobante', 'E01']]);
  });
  it('una factura de noviembre declarada en diciembre sale de noviembre y cuenta una sola vez en diciembre', () => {
    const movida = compra({ origenTipo: 'factura_de_proveedor', origenId: 'f1', periodo: '2026-12' });
    const noviembre = filas([movida]);
    const diciembre = registroDeCompras([movida], [factura({})], new Map(), { desde: '2026-12-01', hasta: '2026-12-31' });
    expect(noviembre).toEqual([]);
    expect(diciembre.map((x) => [x.fuente, x.serie, x.numero, x.fecha])).toEqual([['comprobante', 'E001', '77', '2026-11-05']]);
  });
  it('una factura en dólares anotada con su tipo de cambio suma en soles y la de Compras deja de salir', () => {
    const enDolares = factura({ moneda: 'USD', subtotalCentimos: 10_000, igvCentimos: 1_800, totalCentimos: 11_800 });
    expect(filas([], [enDolares]).map((x) => x.suma)).toEqual([false]);
    const anotada = compra({ origenTipo: 'factura_de_proveedor', origenId: 'f1', moneda: 'USD', tipoCambioMilesimas: 3_700, baseCentimos: 10_000, igvCentimos: 1_800, totalCentimos: 11_800 });
    const f = filas([anotada], [enDolares]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ fuente: 'comprobante', suma: true, baseCentimos: 37_000, igvCentimos: 6_660, totalCentimos: 43_660 });
  });
  it('un proveedor creado dos veces se reconoce por su RUC', () => {
    const docs = new Map([['p1', { tipo: 'ruc', numero: RUC_VALIDO }]]);
    const mismoRuc = compra({ contactoId: 'k9', contactoDocumentoTipo: 'ruc', contactoDocumentoNumero: RUC_VALIDO });
    expect(filas([mismoRuc], [factura({})], docs)).toHaveLength(1);
    expect(filas([compra({ contactoId: 'k9', contactoDocumentoTipo: null, contactoDocumentoNumero: null })], [factura({})], docs)).toHaveLength(2);
  });
  it('el tipo no importa, pero una nota de crédito o de débito nunca es la factura', () => {
    expect(filas([compra({ tipo: '00' })])).toHaveLength(1);
    expect(filas([compra({ tipo: '03' })])).toHaveLength(1);
    expect(filas([compra({ tipo: '07', modificaTipo: '01', modificaSerie: 'E001', modificaNumero: '70' })])).toHaveLength(2);
  });
  it('los ceros a la izquierda y las mayúsculas no los distinguen', () => {
    expect(filas([compra({ serie: 'e001', numero: '77' })], [factura({ serie: 'E001', numero: '00077' })])).toHaveLength(1);
  });
  it('lo dado de baja sigue escondiendo la factura (queda en cero); lo anotado por error no', () => {
    const baja = filas([compra({ estado: 'anulado', anulacion: 'baja', motivoAnulacion: 'baja en SUNAT' })]);
    expect(baja.map((x) => [x.fuente, x.anulado, x.totalCentimos])).toEqual([['comprobante', true, 0]]);
    expect(filas([compra({ estado: 'anulado', anulacion: 'error', motivoAnulacion: 'mal digitado' })]).map((x) => x.fuente)).toEqual(['compras']);
  });
  it('un número que no son solo dígitos no se reconoce, y una factura en dólares no suma', () => {
    expect(filas([compra({})], [factura({ numero: '77-A' })])).toHaveLength(2);
    const usd = filas([], [factura({ moneda: 'USD' })]);
    expect(usd[0]).toMatchObject({ fuente: 'compras', suma: false, moneda: 'USD', id: 'f1' });
  });
});

describe('la misma factura que puede estar dos veces', () => {
  const compra = (c: Partial<ComprobanteDto>) => comp({ id: 'c5', sentido: 'compra', tipo: '01', serie: 'E001', numero: '77', contactoId: 'p1', contactoNombre: 'Papelera Sur', baseCentimos: 5_000, igvCentimos: 900, totalCentimos: 5_900, fechaEmision: '2026-11-05', contactoDocumentoTipo: null, contactoDocumentoNumero: null, ...c });
  const deOtro = { proveedorId: 'p2', proveedorNombre: 'Papelera Andina' };
  const base = { ventas: [], pedidos: [], comprobantes: [], movimientos: [], regimen: 'rmt' as const, fiscal: { razonSocial: 'Mi Empresa SAC', ruc: RUC_VALIDO } };

  it('misma serie, número y total con otro proveedor: salen las dos filas, cuentan las dos y se avisa', () => {
    const filas = registroDeCompras([compra({})], [factura(deOtro)], new Map(), RANGO);
    expect(filas).toHaveLength(2);
    expect(posiblesRepetidas(filas).map(([a, b]) => [a.contacto, b.contacto].sort())).toEqual([['Papelera Andina', 'Papelera Sur']]);
    expect(idsDePosiblesRepetidas(filas)).toEqual(new Set(['c5', 'f1']));
    const repetida = alertasFiscales({ ...base, compras: filas }).find((x) => x.texto.includes('dos veces'));
    expect(repetida).toMatchObject({ nivel: 'bloqueante' });
    expect(repetida?.detalle).toHaveLength(1);
  });

  it('con otro total no hay alerta: dos proveedores pueden tener la misma serie y número', () => {
    const filas = registroDeCompras([compra({ baseCentimos: 9_000, igvCentimos: 1_620, totalCentimos: 10_620 })], [factura(deOtro)], new Map(), RANGO);
    expect(filas).toHaveLength(2);
    expect(posiblesRepetidas(filas)).toEqual([]);
    expect(alertasFiscales({ ...base, compras: filas }).some((x) => x.texto.includes('dos veces'))).toBe(false);
  });

  it('el mismo RUC en dos contactos es la misma factura aunque el total no coincida', () => {
    const conRuc = { contactoDocumentoTipo: 'ruc', contactoDocumentoNumero: RUC_VALIDO };
    const filas = registroDeCompras([compra({ ...conRuc }), compra({ ...conRuc, id: 'c6', contactoId: 'p9', contactoNombre: 'Papelera Sur (duplicada)', baseCentimos: 1_000, igvCentimos: 180, totalCentimos: 1_180 })], [], new Map(), RANGO);
    expect(posiblesRepetidas(filas)).toHaveLength(1);
  });

  it('el mismo proveedor, lo anulado y las notas no son repetidas; los ceros a la izquierda no engañan', () => {
    const mismo = registroDeCompras([compra({})], [factura({ proveedorId: 'p1', numero: '77' })], new Map(), RANGO);
    expect(mismo).toHaveLength(1);
    expect(posiblesRepetidas(mismo)).toEqual([]);
    expect(posiblesRepetidas(registroDeCompras([compra({ estado: 'anulado', anulacion: 'baja' })], [factura(deOtro)], new Map(), RANGO))).toEqual([]);
    expect(posiblesRepetidas(registroDeCompras([compra({ tipo: '07', modificaTipo: '01', modificaSerie: 'E001', modificaNumero: '70' })], [factura(deOtro)], new Map(), RANGO))).toEqual([]);
    expect(posiblesRepetidas(registroDeCompras([compra({ numero: '77' })], [factura({ ...deOtro, numero: '00077' })], new Map(), RANGO))).toHaveLength(1);
  });
});

describe('registro de ventas y de compras', () => {
  it('toma las ventas del mes por fecha de emisión, resta las notas de crédito y deja en cero lo anulado', () => {
    const filas = registroDeVentas([
      comp({}),
      comp({ id: 'c2', numero: '2', tipo: '07', modificaTipo: '01', modificaSerie: 'F001', modificaNumero: '1', baseCentimos: 1_000, igvCentimos: 180, totalCentimos: 1_180 }),
      comp({ id: 'c3', numero: '3', estado: 'anulado' }),
      comp({ id: 'c4', numero: '4', fechaEmision: '2026-12-01' }),
      comp({ id: 'c5', numero: '5', sentido: 'compra' }),
    ], RANGO);
    expect(filas.map((f) => [f.numero, f.baseCentimos, f.igvCentimos, f.anulado])).toEqual([['1', 10_000, 1_800, false], ['2', -1_000, -180, false], ['3', 0, 0, true]]);
    expect(filas[1]?.modifica).toBe('F001-1');
  });

  it('pasa a soles lo que tiene tipo de cambio y no suma lo que no lo tiene', () => {
    const [con, sin] = registroDeVentas([
      comp({ moneda: 'USD', tipoCambioMilesimas: 3_700, baseCentimos: 1_000, igvCentimos: 180, totalCentimos: 1_180 }),
      comp({ id: 'c2', numero: '2', moneda: 'USD' }),
    ], RANGO);
    expect(con).toMatchObject({ baseCentimos: 3_700, igvCentimos: 666, suma: true });
    expect(sin?.suma).toBe(false);
  });

  it('en compras, una factura de Compras ya anotada como comprobante cuenta una sola vez', () => {
    const anotada = comp({ sentido: 'compra', contactoId: 'p1', serie: 'E001', numero: '00077' });
    const filas = registroDeCompras([anotada], [factura({}), factura({ id: 'f2', serie: 'E001', numero: '78', comprobante: 'E001-78' }), factura({ id: 'f3', anuladoEn: '2026-11-06T00:00:00Z', numero: '79' })], new Map(), RANGO);
    expect(filas.map((f) => [f.numero, f.fuente])).toEqual([['78', 'compras'], ['00077', 'comprobante']]);
  });
});

describe('liquidación', () => {
  const ventas = registroDeVentas([comp({}), comp({ id: 'c2', numero: '2', tipo: '03', baseCentimos: 5_000, igvCentimos: 900, totalCentimos: 5_900 })], RANGO);
  const compras = registroDeCompras([
    comp({ id: 'k1', sentido: 'compra', numero: '10', baseCentimos: 4_000, igvCentimos: 720, totalCentimos: 4_720 }),
    comp({ id: 'k2', sentido: 'compra', tipo: '03', numero: '11', baseCentimos: 1_000, igvCentimos: 180, totalCentimos: 1_180 }),
  ], [], new Map(), RANGO);

  it('IGV por pagar = débito − crédito (la boleta de compra no da crédito) − saldo a favor, y el pago a cuenta sale de los ingresos', () => {
    const l = liquidar(ventas, compras, 'rmt', 200);
    expect(l).toMatchObject({ igvDeVentasCentimos: 2_700, igvDeComprasCentimos: 720, igvSinCreditoCentimos: 180, igvPorPagarCentimos: 1_780, ingresosNetosCentimos: 15_000, pagoACuentaCentimos: 150, totalAPagarCentimos: 1_930 });
    expect(liquidar(ventas, compras, 'rer').pagoACuentaCentimos).toBe(225);
  });

  it('si el crédito supera al débito no se paga IGV y queda saldo a favor; el Nuevo RUS no calcula', () => {
    const l = liquidar([], compras, 'rmt');
    expect(l).toMatchObject({ igvPorPagarCentimos: 0, saldoAFavorSiguienteCentimos: 720, pagoACuentaCentimos: 0 });
    expect(liquidar(ventas, compras, 'nrus')).toMatchObject({ igvPorPagarCentimos: 0, pagoACuentaCentimos: 0, tasaDeRentaMilesimas: null });
  });
});

describe('alertas', () => {
  const base = { compras: [], pedidos: [], comprobantes: [], movimientos: [], regimen: 'rmt' as const, fiscal: { razonSocial: 'Mi Empresa SAC', ruc: RUC_VALIDO } };
  const textos = (a: ReturnType<typeof alertasFiscales>) => a.map((x) => `${x.nivel}: ${x.texto}`);

  it('pide revisar una factura sin RUC válido, una boleta grande sin documento y un IGV que no es el 18 %', () => {
    const ventas = registroDeVentas([
      comp({ contactoDocumentoTipo: 'dni', contactoDocumentoNumero: '45678912' }),
      comp({ id: 'c2', numero: '2', tipo: '03', contactoId: null, contactoNombre: null, contactoDocumentoTipo: null, contactoDocumentoNumero: null, baseCentimos: 70_000, igvCentimos: 12_600, totalCentimos: 82_600 }),
      comp({ id: 'c3', numero: '3', igvCentimos: 1_000, totalCentimos: 11_000 }),
    ], RANGO);
    const a = alertasFiscales({ ...base, ventas });
    expect(textos(a).filter((t) => t.startsWith('bloqueante'))).toEqual([
      expect.stringContaining('Facturas de venta sin RUC válido'),
      expect.stringContaining('Boletas de más de S/ 700'),
      expect.stringContaining('El IGV no es el 18 %'),
    ]);
  });

  it('avisa del pedido sin comprobante, de lo que difiere del pedido y de los saltos de numeración', () => {
    const ventas = registroDeVentas([comp({ origenTipo: 'pedido', origenId: 'p-2', numero: '1' }), comp({ id: 'c2', numero: '4' })], RANGO);
    const a = alertasFiscales({ ...base, ventas, pedidos: [pedido({}), pedido({ id: 'p-2', codigo: 'PED-2', totalCentimos: 20_000 })], comprobantes: [comp({ origenTipo: 'pedido', origenId: 'p-2' })] });
    const t = textos(a);
    expect(t).toContainEqual(expect.stringMatching(/^aviso: 1 pedido del mes no tiene comprobante anotado \(S\/ 118\.00/));
    expect(t).toContainEqual(expect.stringContaining('no suma lo mismo que el pedido'));
    expect(t).toContainEqual(expect.stringContaining('Saltos en la numeración'));
    expect(a.find((x) => x.texto.startsWith('1 pedido'))?.detalle).toEqual(['PED-1 · Cliente SAC · S/ 118.00']);
  });

  it('lo bloqueante va antes que los avisos y un mes limpio no trae nada', () => {
    const ventas = registroDeVentas([comp({})], RANGO);
    expect(alertasFiscales({ ...base, ventas, pedidos: [pedido({ id: 'p-1' })], comprobantes: [comp({ origenTipo: 'pedido', origenId: 'p-1' })], regimen: 'rmt' })).toEqual([]);
    const sucio = alertasFiscales({ ...base, ventas: registroDeVentas([comp({ contactoDocumentoNumero: null })], RANGO), pedidos: [pedido({})], fiscal: { razonSocial: null, ruc: null } });
    expect(sucio.map((x) => x.nivel)).toEqual(['bloqueante', 'bloqueante', 'aviso']);
  });

  it('encuentra los huecos de cada serie', () => {
    const filas = registroDeVentas([comp({ numero: '1' }), comp({ id: 'c2', numero: '2' }), comp({ id: 'c3', numero: '5' }), comp({ id: 'c4', serie: 'B001', numero: '10', tipo: '03' })], RANGO);
    expect(huecosDeCorrelativo(filas)).toEqual(['F001: faltan 2 entre 1 y 5']);
  });
});

describe('armarDeclaracion', () => {
  it('lee el documento del proveedor de Compras para validar el RUC y arma todo junto', () => {
    const d = armarDeclaracion({
      mes: '2026-11', rango: RANGO, comprobantes: [comp({})], facturas: [factura({})], pedidos: [], movimientos: [], fiscal: { razonSocial: 'Mi Empresa', ruc: RUC_VALIDO },
      documentos: new Map([['p1', `RUC ${RUC_VALIDO}`]]), opciones: { regimen: 'rmt', saldoAFavorCentimos: 0 },
    });
    expect(d.ventas).toHaveLength(1);
    expect(d.compras).toHaveLength(1);
    expect(d.compras[0]).toMatchObject({ documentoTipo: 'ruc', documentoNumero: RUC_VALIDO });
    expect(d.alertas.filter((a) => a.nivel === 'bloqueante')).toEqual([]);
    expect(d.liquidacion.igvPorPagarCentimos).toBe(900);
  });
});

describe('ajustes del paso 1', () => {
  it('un comprobante anulado por error sale del registro y uno dado de baja queda en cero', () => {
    const filas = registroDeVentas([comp({}), comp({ id: 'c2', numero: '2', estado: 'anulado', anulacion: 'error' }), comp({ id: 'c3', numero: '3', estado: 'anulado', anulacion: 'baja' }), comp({ id: 'c4', numero: '4', estado: 'anulado', anulacion: null })], RANGO);
    expect(filas.map((f) => [f.numero, f.anulado])).toEqual([['1', false], ['3', true], ['4', true]]);
  });

  it('en compras el IGV de 10.5 % de restaurantes y hoteles no es error, pero en ventas sí', () => {
    const reducida = { baseCentimos: 10_000, igvCentimos: 1_050, totalCentimos: 11_050 };
    const base = { pedidos: [], comprobantes: [], movimientos: [], regimen: 'rmt' as const, fiscal: { razonSocial: 'Mi Empresa', ruc: RUC_VALIDO } };
    const compras = registroDeCompras([comp({ sentido: 'compra', ...reducida })], [], new Map(), RANGO);
    expect(alertasFiscales({ ...base, ventas: [], compras }).filter((a) => a.nivel === 'bloqueante')).toEqual([]);
    const ventas = registroDeVentas([comp({ ...reducida })], RANGO);
    expect(alertasFiscales({ ...base, ventas, compras: [] }).map((a) => a.texto)).toContainEqual(expect.stringContaining('El IGV no es el 18 %'));
  });

  it('con ventas sin IGV y compras con IGV avisa de la prorrata', () => {
    const ventas = registroDeVentas([comp({ baseCentimos: 0, igvCentimos: 0, noGravadoCentimos: 5_000, totalCentimos: 5_000 })], RANGO);
    const compras = registroDeCompras([comp({ sentido: 'compra', numero: '9' })], [], new Map(), RANGO);
    const a = alertasFiscales({ ventas, compras, pedidos: [], comprobantes: [], movimientos: [], regimen: 'rmt', fiscal: { razonSocial: 'Mi Empresa', ruc: RUC_VALIDO } });
    expect(a.map((x) => x.texto)).toContainEqual(expect.stringContaining('prorrata'));
  });

  it('la tasa del contador manda sobre la del régimen, y en el Nuevo RUS no se calcula', () => {
    const ventas = registroDeVentas([comp({})], RANGO);
    expect(liquidar(ventas, [], 'rmt', 0, 800).pagoACuentaCentimos).toBe(80);
    expect(liquidar(ventas, [], 'rmt').pagoACuentaCentimos).toBe(100);
    expect(liquidar(ventas, [], 'nrus', 0, 800).pagoACuentaCentimos).toBe(0);
  });
});

describe('segunda revisión', () => {
  it('el total de un comprobante en dólares es la suma de sus partes ya convertidas', () => {
    const [f] = registroDeVentas([comp({ moneda: 'USD', tipoCambioMilesimas: 3_715, baseCentimos: 1_001, igvCentimos: 180, totalCentimos: 1_181 })], RANGO);
    expect(f?.totalCentimos).toBe((f?.baseCentimos ?? 0) + (f?.igvCentimos ?? 0) + (f?.noGravadoCentimos ?? 0));
  });

  it('una factura de Compras no se cuenta otra vez si su comprobante anotado es de otro mes', () => {
    const anotado = comp({ sentido: 'compra', contactoId: 'p1', serie: 'E001', numero: '77', fechaEmision: '2026-10-28' });
    const filas = registroDeCompras([anotado], [factura({ fecha: '2026-11-02' })], new Map(), RANGO);
    expect(filas).toEqual([]);
  });

  it('avisa si el comprobante de un pedido tiene fecha de otro mes', () => {
    const ventas = registroDeVentas([comp({ origenTipo: 'pedido', origenId: 'p-1', fechaEmision: '2026-11-10' })], RANGO);
    const delPedido = comp({ origenTipo: 'pedido', origenId: 'p-1', fechaEmision: '2026-12-10' });
    const a = alertasFiscales({ ventas, compras: [], pedidos: [pedido({ id: 'p-1', fecha: '2026-11-05' } as Partial<PedidoDeListaDto>)], comprobantes: [delPedido], movimientos: [], regimen: 'rmt', fiscal: { razonSocial: 'Mi Empresa', ruc: RUC_VALIDO } });
    expect(a.map((x) => x.texto)).toContainEqual(expect.stringContaining('fecha de otro mes'));
  });
});

describe('paso 7: facturas anuladas en Compras y compras declaradas en otro mes', () => {
  const desdeCompras = (c: Partial<ComprobanteDto> = {}) => comp({ id: 'c5', sentido: 'compra', serie: 'E001', numero: '77', contactoId: 'p1', contactoNombre: 'Papelera', origenTipo: 'factura_de_proveedor', origenId: 'f1', ...c });
  const anuladas = new Map([['f1', 'E001-77']]);
  const entrada = { pedidos: [], comprobantes: [], movimientos: [], regimen: 'rmt' as const, fiscal: { razonSocial: 'Mi Empresa', ruc: RUC_VALIDO } };
  const textoDelAviso = 'Comprobantes que vienen de una factura anulada en Compras: revisa si también debes anularlos aquí:';

  it('avisa del comprobante que sigue contando aunque su factura se anuló en Compras', () => {
    const compras = registroDeCompras([desdeCompras()], [], new Map([['p1', { tipo: 'ruc', numero: RUC_VALIDO }]]), RANGO);
    const a = alertasFiscales({ ...entrada, ventas: [], compras, facturasAnuladas: anuladas });
    expect(a.find((x) => x.texto === textoDelAviso)).toMatchObject({ nivel: 'aviso', detalle: ['Factura E001-77 · Papelera'] });
  });

  it('no avisa si la factura sigue vigente, si el comprobante ya se anuló o si no se pudo leer Compras', () => {
    const vivo = registroDeCompras([desdeCompras()], [], new Map(), RANGO);
    const anulado = registroDeCompras([desdeCompras({ estado: 'anulado', anulacion: 'baja' })], [], new Map(), RANGO);
    const avisos = (compras: typeof vivo, facturasAnuladas?: ReadonlyMap<string, string> | null) => alertasFiscales({ ...entrada, ventas: [], compras, facturasAnuladas }).map((x) => x.texto);
    expect(avisos(vivo, new Map([['otra', 'E001-1']]))).not.toContain(textoDelAviso);
    expect(avisos(anulado, anuladas)).not.toContain(textoDelAviso);
    expect(avisos(vivo, null)).not.toContain(textoDelAviso);
    expect(avisos(vivo)).not.toContain(textoDelAviso);
  });

  it('un comprobante que no nació de una factura de Compras no se avisa, ni suelto ni con otro origen que casualmente tenga ese id', () => {
    const avisos = (c: Partial<ComprobanteDto>) => alertasFiscales({ ...entrada, ventas: [], compras: registroDeCompras([comp({ sentido: 'compra', serie: 'E001', numero: '77', contactoId: 'p1', ...c })], [], new Map(), RANGO), facturasAnuladas: anuladas }).map((x) => x.texto);
    expect(avisos({})).not.toContain(textoDelAviso);
    expect(avisos({ origenTipo: 'pedido', origenId: 'f1' })).not.toContain(textoDelAviso);
  });

  it('una compra declarada después de su mes dice en el registro de qué mes es', () => {
    const tarde = comp({ id: 'c9', sentido: 'compra', serie: 'F008', numero: '9', fechaEmision: '2026-10-28', periodo: '2026-11' });
    const normal = comp({ id: 'c8', sentido: 'compra', serie: 'F008', numero: '8', fechaEmision: '2026-11-03' });
    const d = armarDeclaracion({ mes: '2026-11', rango: RANGO, comprobantes: [tarde, normal], facturas: [], pedidos: [], movimientos: [], fiscal: entrada.fiscal, documentos: new Map(), opciones: { regimen: 'rmt', saldoAFavorCentimos: 0 } });
    const registro = hojasDeDeclaracion(d, []).find((h) => h.nombre === 'Registro de compras');
    expect(registro?.filas.map((f) => (f as unknown[]).at(-1))).toEqual(['Emitida en octubre de 2026', '']);
    expect(d.compras.map((f) => f.periodo)).toEqual(['2026-11', '2026-11']);
  });
});
