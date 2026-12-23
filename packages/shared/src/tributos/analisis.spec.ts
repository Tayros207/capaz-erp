import { describe, expect, it } from 'vitest';
import { tributosAnalizadosSchema, tributosSimuladosSchema, type ClaveDeEscenario, type PartidaDeSimulacion } from '../contratos/registro-analisis-tributos.js';
import type { ComprobanteDto } from '../contratos/registro-comprobantes.js';
import { analizarTributos, entradaDeEscenarios, type EntradaDelAnalisis } from './analisis.js';
import type { PedidoDelPeriodo } from './estimacion.js';
import { simularTributos } from './escenarios.js';
import type { EntradaDelMes } from './mes.js';
import { comprobanteDePrueba } from './pruebas-de-tributos.js';
import { rangoDelMes, registroDeCompras, registroDeVentas } from './registros.js';

type Caso = { mes?: string; hoy?: string; comprobantes?: ComprobanteDto[]; pedidos?: PedidoDelPeriodo[] | null; sinModulo?: boolean; conDias?: boolean } & Partial<Pick<EntradaDelMes, 'politica' | 'saldoAFavorCentimos' | 'fiscal' | 'lectura'>>;
const RMT = { regimen: 'rmt' as const, tasaDeRentaMilesimas: null, personalizada: true };
const pedido = (id: string, fecha: string, totalCentimos: number, igvCentimos: number): PedidoDelPeriodo => ({ id, codigo: `PED-${id}`, clienteNombre: 'Cliente', fecha, totalCentimos, igvCentimos });
let n = 0;
const venta = (fechaEmision: string, baseCentimos: number, c: Partial<ComprobanteDto> = {}) => comprobanteDePrueba({ id: `v${(n += 1)}`, numero: String(n), fechaEmision, baseCentimos, igvCentimos: Math.round(baseCentimos * 0.18), ...c });
const compra = (fechaEmision: string, baseCentimos: number, c: Partial<ComprobanteDto> = {}) => venta(fechaEmision, baseCentimos, { sentido: 'compra', serie: 'E001', ...c });

function entrada({ mes = '2026-12', hoy = '2026-12-10', comprobantes = [], pedidos = [], sinModulo = false, conDias = false, ...delMes }: Caso): EntradaDelAnalisis {
  const ventasDe = (m: string) => registroDeVentas(comprobantes, rangoDelMes(m));
  const comprasDe = (m: string) => registroDeCompras(comprobantes, [], new Map(), rangoDelMes(m));
  return {
    delMes: {
      mes, hoy, ventas: ventasDe(mes), compras: comprasDe(mes), comprobantes, pedidos: pedidos && pedidos.filter((p) => p.fecha.startsWith(mes)), movimientos: [], politica: RMT,
      fiscal: { razonSocial: 'Imprenta de prueba', ruc: '20600000001' }, saldoAFavorCentimos: 0, lectura: 'incluidas', facturasAnuladas: null, avisos: [], ...delMes,
    },
    ventasDe, comprasDe, pedidos, sinModuloDePedidos: sinModulo, conDias,
  };
}
const analizar = (c: Caso) => tributosAnalizadosSchema.parse(analizarTributos(entrada(c)));
const de = (r: ReturnType<typeof analizar>, clave: ClaveDeEscenario) => r.escenarios.find((x) => x.clave === clave)!;
const claves = (r: ReturnType<typeof analizar>) => r.lecturas.map((l) => l.clave);

describe('los tres escenarios', () => {
  it('sin ventas anotadas pero con pedidos: lo anotado no da cifra y las proyecciones sí', () => {
    const r = analizar({ pedidos: [pedido('a', '2026-12-05', 118_000, 18_000)] });
    expect(de(r, 'anotado')).toMatchObject({ rotulo: 'Estimado', cifra: null, motivo: expect.stringContaining('Faltan ventas') });
    expect(de(r, 'facturando_todo')).toMatchObject({ rotulo: 'Proyección', cifra: { igvPorPagarCentimos: 18_000, pagoACuentaCentimos: 1_000, totalAPagarCentimos: 19_000 }, confianza: { nivel: 'alta' } });
    // 10 días a S/ 100 diarios sin IGV: cerraría en S/ 3,100.
    expect(de(r, 'proyeccion')).toMatchObject({ rotulo: 'Proyección', cifra: { ingresosNetosCentimos: 310_000, igvPorPagarCentimos: 55_800, pagoACuentaCentimos: 3_100 }, confianza: { nivel: 'baja', porQue: expect.stringContaining('no hay ningún mes anterior') } });
    expect(r).toMatchObject({ principal: 'facturando_todo', ventasConComprobantePorcentaje: 0 });
    expect(r.meses.at(-1)).toMatchObject({ anotado: null, facturandoTodo: { igvCentimos: 18_000, rentaCentimos: 1_000 }, sinComprobanteCentimos: 100_000 });
  });

  it('con todo facturado, lo anotado manda y es lo mismo que facturar todo', () => {
    const r = analizar({ comprobantes: [venta('2026-12-05', 100_000, { origenTipo: 'pedido', origenId: 'a' })], pedidos: [pedido('a', '2026-12-05', 118_000, 18_000)] });
    expect(r).toMatchObject({ principal: 'anotado', ventasConComprobantePorcentaje: 100 });
    expect(de(r, 'facturando_todo').cifra).toEqual(de(r, 'anotado').cifra);
    expect(de(r, 'anotado').cifra).toEqual(r.estimacion.cifra);
  });

  it('una venta que no dice de qué pedido sale puede contarse dos veces: lo avisa y baja la confianza', () => {
    const r = analizar({ comprobantes: [venta('2026-12-05', 100_000)], pedidos: [pedido('a', '2026-12-05', 118_000, 18_000)] });
    expect(de(r, 'facturando_todo')).toMatchObject({ confianza: { nivel: 'media' }, avisos: [expect.stringContaining('dos veces')] });
    expect(r.ventasConComprobantePorcentaje).toBe(50);
  });

  it('un mes sin datos no inventa nada', () => {
    const r = analizar({ conDias: true });
    expect(r.escenarios.map((x) => x.cifra)).toEqual([null, null, null]);
    expect(r.escenarios.every((x) => x.motivo)).toBe(true);
    expect(r).toMatchObject({ principal: null, meses: [], ventasConComprobantePorcentaje: null });
    expect(claves(r)).toEqual(['anotar', 'vencimiento']);
  });

  it('un mes ya cerrado no se proyecta', () => {
    const r = analizar({ mes: '2026-11', comprobantes: [venta('2026-11-05', 100_000)], conDias: true });
    expect(de(r, 'proyeccion')).toMatchObject({ cifra: null, motivo: expect.stringContaining('ya cerró') });
    expect(r.dias).toHaveLength(30);
    expect(r.dias.at(-1)).toEqual({ dia: 30, vendidoCentimos: 100_000, proyectadoCentimos: null });
  });

  it('el primer día, sin meses anteriores, lo dice en vez de proyectar', () => {
    const r = analizar({ hoy: '2026-12-01', pedidos: [pedido('a', '2026-12-01', 118_000, 18_000)] });
    expect(de(r, 'proyeccion')).toMatchObject({ cifra: null, motivo: expect.stringContaining('muy pronto') });
    expect(de(r, 'facturando_todo').cifra).not.toBeNull();
  });

  it('los dólares suman con su tipo de cambio; sin él no suman y se avisa', () => {
    const con = analizar({ comprobantes: [venta('2026-12-05', 100_000, { moneda: 'USD', tipoCambioMilesimas: 3_750 })] });
    expect(de(con, 'anotado').cifra?.ingresosNetosCentimos).toBe(375_000);
    const sin = analizar({ comprobantes: [venta('2026-12-05', 100_000, { moneda: 'USD' })], pedidos: [pedido('a', '2026-12-06', 118_000, 18_000)] });
    expect(de(sin, 'anotado').cifra).toBeNull();
    expect(de(sin, 'facturando_todo').cifra?.ingresosNetosCentimos).toBe(100_000);
    expect(de(sin, 'facturando_todo').avisos.join(' ')).toContain('tipo de cambio');
  });

  it('las notas de crédito restan de lo vendido y de lo proyectado', () => {
    const r = analizar({ comprobantes: [venta('2026-12-04', 200_000), venta('2026-12-06', 100_000, { tipo: '07', serie: 'FC01' })], conDias: true });
    expect(de(r, 'anotado').cifra?.igvPorPagarCentimos).toBe(18_000);
    expect(de(r, 'proyeccion').cifra?.ingresosNetosCentimos).toBe(310_000);
    expect(r.dias[4]?.vendidoCentimos).toBe(200_000);
    expect(r.dias[5]?.vendidoCentimos).toBe(100_000);
  });

  it('sin poder ver los pedidos proyecta solo lo anotado y lo dice; sin el módulo, no hay reparo', () => {
    const comprobantes = [venta('2026-12-05', 100_000)];
    const sinPermiso = analizar({ comprobantes, pedidos: null });
    expect(de(sinPermiso, 'facturando_todo').cifra).toBeNull();
    expect(de(sinPermiso, 'proyeccion').avisos.join(' ')).toContain('No puedes ver los pedidos');
    expect(sinPermiso.meses.at(-1)?.sinComprobanteCentimos).toBeNull();
    expect(de(analizar({ comprobantes, pedidos: null, sinModulo: true }), 'proyeccion').avisos).toEqual([]);
  });

  it('en el Nuevo RUS ningún escenario calcula', () => {
    const r = analizar({ comprobantes: [venta('2026-12-05', 100_000)], politica: { regimen: 'nrus', tasaDeRentaMilesimas: null, personalizada: true } });
    expect(r.escenarios.every((x) => x.cifra === null && x.motivo?.includes('cuota fija'))).toBe(true);
    expect(r.principal).toBeNull();
  });

  it('lo proyectado también cuenta para el salto de tasa de las 300 UIT', () => {
    const r = analizar({ comprobantes: [venta('2026-11-05', 100_000_000), venta('2026-12-05', 60_000_000)] });
    expect(de(r, 'anotado').cifra?.tasaDeRentaMilesimas).toBe(1000);
    expect(de(r, 'proyeccion').cifra?.tasaDeRentaMilesimas).toBe(1500);
  });
});

describe('la historia y los días', () => {
  it('empieza en el primer mes con datos y no pasa de doce', () => {
    expect(analizar({ comprobantes: [venta('2026-10-05', 100_000)] }).meses.map((m) => m.mes)).toEqual(['2026-10', '2026-11', '2026-12']);
    const muchos = Array.from({ length: 20 }, (_, i) => venta(new Date(Date.UTC(2025, 4 + i, 5)).toISOString().slice(0, 10), 100_000));
    expect(analizar({ comprobantes: muchos }).meses.map((m) => m.mes)).toEqual(expect.arrayContaining(['2026-01', '2026-12']));
    expect(analizar({ comprobantes: muchos }).meses).toHaveLength(12);
  });

  it('un mes incompleto no lleva IGV ni renta de lo anotado', () => {
    const r = analizar({ comprobantes: [venta('2026-11-05', 100_000), venta('2026-12-05', 100_000)], pedidos: [pedido('a', '2026-11-20', 118_000, 18_000)] });
    expect(r.meses[0]).toMatchObject({ mes: '2026-11', anotado: null, facturandoTodo: { igvCentimos: 36_000 } });
    expect(r.meses[1]).toMatchObject({ anotado: { igvCentimos: 18_000, rentaCentimos: 1_000 } });
  });

  it('la línea de lo vendido llega hasta hoy, y la proyectada sale de ahí y termina en el cierre', () => {
    const r = analizar({ pedidos: [pedido('a', '2026-12-05', 118_000, 18_000)], conDias: true });
    expect(r.dias).toHaveLength(31);
    expect(r.dias[9]).toEqual({ dia: 10, vendidoCentimos: 100_000, proyectadoCentimos: 100_000 });
    expect(r.dias[10]?.vendidoCentimos).toBeNull();
    expect(r.dias.at(-1)?.proyectadoCentimos).toBe(de(r, 'proyeccion').cifra?.ingresosNetosCentimos);
    expect(analizar({}).dias).toEqual([]);
  });
});

describe('las lecturas y el plazo', () => {
  it('dice cuánto falta, qué pesa, qué descuenta y qué anotar', () => {
    const r = analizar({ comprobantes: [compra('2026-12-02', 50_000), compra('2026-12-03', 10_000, { tipo: '03', serie: 'B001' })], pedidos: [pedido('a', '2026-12-05', 118_000, 18_000)] });
    expect(claves(r)).toEqual(['anotar', 'sin-facturar', 'peso', 'compras', 'vencimiento']);
    const texto = r.lecturas.map((l) => `${l.titulo} ${l.texto}`).join(' ');
    for (const t of ['S/ 90.00 de IGV', '50 % del IGV de tus ventas', 'S/ 18.00 de IGV están en boletas', '19 de enero', '(Proyección)']) expect(texto, t).toContain(t);
    expect(r.diasParaVencer).toBe(40);
  });

  it('si el mes anterior dejó saldo a favor lo sugiere, hasta que se escribe', () => {
    const comprobantes = [venta('2026-11-05', 100_000), compra('2026-11-06', 300_000), venta('2026-12-05', 100_000)];
    expect(analizar({ comprobantes })).toMatchObject({ saldoAFavorDelMesAnteriorCentimos: 36_000, lecturas: expect.arrayContaining([expect.objectContaining({ clave: 'saldo' })]) });
    expect(claves(analizar({ comprobantes, saldoAFavorCentimos: 36_000 }))).not.toContain('saldo');
  });

  it('avisa del mes anterior mientras se pueda declarar', () => {
    expect(analizar({}).porDeclarar).toEqual({ mes: '2026-11', vence: '2026-12-18' });
    expect(analizar({ mes: '2026-11' }).porDeclarar).toBeNull();
    expect(analizar({ hoy: '2026-12-23' }).porDeclarar).toBeNull();
  });

  it('compara el ritmo solo con meses anteriores y una semana corrida', () => {
    const comprobantes = [venta('2026-11-05', 300_000), venta('2026-12-02', 200_000)];
    expect(analizar({ comprobantes }).lecturas.find((l) => l.clave === 'ritmo')?.titulo).toBe('Vendes 100 % más por día que antes');
    expect(claves(analizar({ comprobantes, hoy: '2026-12-04' }))).not.toContain('ritmo');
  });
});

describe('simularTributos', () => {
  const simular = (c: Caso, partida: PartidaDeSimulacion, ventaCentimos: number, compraCentimos: number) =>
    tributosSimuladosSchema.parse(simularTributos(entradaDeEscenarios(entrada(c)).entrada, { partida, ventaCentimos, compraCentimos, tasaIgvMilesimas: 18_000 }));

  it('vender suma IGV y renta; comprar con factura descuenta IGV y con boleta no', () => {
    const r = simular({ comprobantes: [venta('2026-12-05', 100_000)] }, 'anotado', 118_000, 59_000);
    expect(r.antes?.totalAPagarCentimos).toBe(19_000);
    expect(r.conBoleta?.totalAPagarCentimos).toBe(38_000);
    expect(r.conFactura?.totalAPagarCentimos).toBe(29_000);
  });

  it('desde cero sirve aunque el mes esté vacío, y sin montos no cambia nada', () => {
    expect(simular({}, 'cero', 118_000, 0).conFactura?.totalAPagarCentimos).toBe(19_000);
    const igual = simular({ comprobantes: [venta('2026-12-05', 100_000)] }, 'anotado', 0, 0);
    expect(igual.conFactura).toEqual(igual.antes);
  });

  it('si la partida no tiene cifra dice por qué y no calcula', () => {
    expect(simular({}, 'proyeccion', 118_000, 0)).toMatchObject({ antes: null, conFactura: null, conBoleta: null, motivo: expect.stringContaining('no hay de dónde proyectar') });
  });
});
