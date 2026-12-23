import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { analizarTributos, rangoDelMes, registroDeCompras, registroDeVentas, SELLO_DE_ESTIMADO, SELLO_DE_PROYECCION, type ComprobanteDto, type PedidoDelPeriodo, type Regimen, type TributosAnalizadosDto, type TributosSimuladosDto } from '@capaz/shared';
import { cuentaRegresiva, impuestosPorMes, partidasPosibles, puntosDelMes, resultadoDeSimular, ventasContraCompras, vistaInicial } from './logica-de-analisis.ts';
import { AnalisisDelMes } from './pantalla-tributos.tsx';
import { ResultadoDeSimular } from './simulador-de-tributos.tsx';

const comprobante = (c: Partial<ComprobanteDto>): ComprobanteDto => ({
  id: 'v1', sentido: 'venta', tipo: '01', serie: 'F001', numero: '1', fechaEmision: '2026-12-05', fechaVencimiento: null, contactoId: 'k1', contactoNombre: 'Cliente', contactoDocumentoTipo: 'ruc', contactoDocumentoNumero: '20100070970',
  baseCentimos: 100_000, igvCentimos: 18_000, noGravadoCentimos: 0, totalCentimos: 118_000, moneda: 'PEN', tipoCambioMilesimas: null, modificaTipo: null, modificaSerie: null, modificaNumero: null, origenTipo: null, origenId: null,
  conRucDelComprador: null, contactoEsNuevoRus: false, primeroId: c.id ?? 'v1', notas: null, estado: 'vigente', motivoAnulacion: null, anulacion: null, creadoEn: '2026-12-05T10:00:00.000Z', periodo: (c.fechaEmision ?? '2026-12-05').slice(0, 7), ...c,
});
const PEDIDO: PedidoDelPeriodo = { id: 'p1', codigo: 'PED-1', clienteNombre: 'Cliente', fecha: '2026-12-05', totalCentimos: 118_000, igvCentimos: 18_000 };

function analizar({ mes = '2026-12', hoy = '2026-12-10', comprobantes = [], pedidos = [], regimen = 'rmt' }: { mes?: string; hoy?: string; comprobantes?: ComprobanteDto[]; pedidos?: PedidoDelPeriodo[]; regimen?: Regimen }): TributosAnalizadosDto {
  const ventasDe = (m: string) => registroDeVentas(comprobantes, rangoDelMes(m));
  const comprasDe = (m: string) => registroDeCompras(comprobantes, [], new Map(), rangoDelMes(m));
  return analizarTributos({
    delMes: {
      mes, hoy, ventas: ventasDe(mes), compras: comprasDe(mes), comprobantes, pedidos: pedidos.filter((p) => p.fecha.startsWith(mes)), movimientos: [], politica: { regimen, tasaDeRentaMilesimas: null, personalizada: true },
      fiscal: { razonSocial: 'Imprenta de prueba', ruc: '20600000001' }, saldoAFavorCentimos: 0, lectura: 'incluidas', facturasAnuladas: null, avisos: [],
    },
    ventasDe, comprasDe, pedidos, sinModuloDePedidos: false, conDias: true,
  });
}
const pintar = (a: TributosAnalizadosDto) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><MemoryRouter><AnalisisDelMes a={a} saldoAFavorCentimos={0} /></MemoryRouter></QueryClientProvider>);

describe('la pantalla de Tributos', () => {
  it('sin ventas anotadas pero con pedidos: la cifra grande va rotulada como proyección y se dice qué falta', () => {
    const h = pintar(analizar({ pedidos: [PEDIDO] }));
    for (const t of ['S/ 190.00', 'No es lo que se declara', 'Todavía no se puede estimar', '/comprobantes?ver=ventas&amp;mes=2026-12', 'Faltan ventas', '0 %', 'Antes toca noviembre de 2026', SELLO_DE_PROYECCION]) expect(h, t).toContain(t);
    expect(h).not.toContain('Con lo anotado hasta hoy');
  });

  it('con las ventas completas la cifra es la estimada y el cierre va aparte', () => {
    const h = pintar(analizar({ comprobantes: [comprobante({})] }));
    for (const t of ['Con lo anotado hasta hoy', 'Al cierre del mes podría ser', 'Confianza baja', '100 %', '18 de diciembre', '19 de enero de 2027', '40', 'días para pagar', 'Vendido', 'Ver datos', SELLO_DE_ESTIMADO]) expect(h, t).toContain(t);
    expect(h).not.toContain('Todavía no se puede estimar');
  });

  it('un mes vacío no muestra cifras ni gráficos rotos: dice qué hacer', () => {
    const h = pintar(analizar({}));
    for (const t of ['Todavía no hay ventas ni pedidos este mes', 'No hay ventas ni compras anotadas en los últimos doce meses', 'Ningún mes tiene las ventas anotadas']) expect(h, t).toContain(t);
    expect(h.match(/Sin cifra/g)).toHaveLength(3);
  });

  it('en el Nuevo RUS no simula ni compara impuestos', () => {
    const h = pintar(analizar({ regimen: 'nrus', comprobantes: [comprobante({})] }));
    expect(h).toContain('cuota fija');
    expect(h).not.toContain('¿Y si vendo o compro más?');
  });
});

describe('los datos de los gráficos', () => {
  it('los pedidos sin comprobante van sobre las ventas y solo si los hay', () => {
    const con = ventasContraCompras(analizar({ pedidos: [PEDIDO] }).meses);
    expect(con.series.map((s) => [s.nombre, s.columna, s.hueca ?? false])).toEqual([['Ventas anotadas', 0, false], ['Pedidos sin comprobante', 0, true], ['Compras anotadas', 1, false]]);
    expect(con.categorias).toEqual([{ corto: 'dic', nombre: 'diciembre de 2026', valores: [0, 100_000, 0] }]);
    expect(ventasContraCompras(analizar({ comprobantes: [comprobante({})] }).meses).series).toHaveLength(2);
  });

  it('un mes incompleto queda sin valor (no en cero) y se nombra; la vista abre donde hay cifra', () => {
    const { meses } = analizar({ comprobantes: [comprobante({})], pedidos: [{ ...PEDIDO, fecha: '2026-11-05' }] });
    const g = impuestosPorMes(meses, 'anotado');
    expect(g.categorias.map((c) => c.valores)).toEqual([[null, null], [18_000, 1_000]]);
    expect(g.sinCifra).toEqual(['noviembre']);
    expect(impuestosPorMes(meses, 'facturandoTodo').series.every((s) => s.hueca)).toBe(true);
    expect(vistaInicial(meses)).toBe('anotado');
    expect(vistaInicial(analizar({ pedidos: [PEDIDO] }).meses)).toBe('facturandoTodo');
  });

  it('el día a día cambia de lo real a lo proyectado en el día de hoy', () => {
    const p = puntosDelMes(analizar({ pedidos: [PEDIDO] }));
    expect(p[9]).toEqual({ corto: '10', nombre: '10 de diciembre', real: 100_000, proyectado: 100_000 });
    expect(p[30]).toMatchObject({ real: null, proyectado: 310_000 });
  });

  it('cuenta los días que faltan', () => {
    expect([27, 7, 1, 0, -2].map((d) => { const c = cuentaRegresiva(d)!; return `${c.numero} ${c.texto} ${c.tono}`; })).toEqual(['27 días para pagar neutro', '7 días para pagar aviso', '1 día para pagar aviso', 'Hoy es el último día peligro', '2 días de vencido peligro']);
    expect(cuentaRegresiva(null)).toBeNull();
  });
});

describe('el simulador', () => {
  const cifra = (totalAPagarCentimos: number) => ({ igvDeVentasCentimos: 0, igvDeComprasCentimos: 0, saldoAFavorAnteriorCentimos: 0, igvPorPagarCentimos: totalAPagarCentimos, saldoAFavorSiguienteCentimos: 0, ingresosNetosCentimos: 0, tasaDeRentaMilesimas: 1000, pagoACuentaCentimos: 0, totalAPagarCentimos });
  const r: TributosSimuladosDto = { mes: '2026-12', sello: '', partida: 'anotado', ventaCentimos: 1, compraCentimos: 1, tasaIgvMilesimas: 18_000, antes: cifra(10_000), conFactura: cifra(7_000), conBoleta: cifra(16_000), motivo: null, avisos: [] };

  it('solo deja partir de lo que tiene cifra, y desde cero siempre', () => {
    expect(partidasPosibles(analizar({ pedidos: [PEDIDO] }).escenarios).map((o) => o.valor)).toEqual(['facturando_todo', 'proyeccion', 'cero']);
    expect(partidasPosibles(analizar({}).escenarios).map((o) => o.valor)).toEqual(['cero']);
  });

  it('dice cuánto se paga, cuánto cambia y qué cuesta comprar con boleta', () => {
    expect(resultadoDeSimular(r, 'factura')).toMatchObject({ totalCentimos: 7_000, cambioCentimos: -3_000, boletaCuestaCentimos: 9_000 });
    const h = renderToStaticMarkup(<ResultadoDeSimular r={r} con="factura" />);
    for (const t of ['S/ 70.00', 'S/ 30.00 menos que antes', 'Con boleta pagarías S/ 90.00 más']) expect(h, t).toContain(t);
    expect(renderToStaticMarkup(<ResultadoDeSimular r={{ ...r, antes: null, conFactura: null, conBoleta: null, motivo: 'No hay cifra.' }} con="boleta" />)).toContain('No hay cifra.');
  });
});
