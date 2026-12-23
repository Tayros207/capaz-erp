import type { ClaveDeEscenario, EscenarioDto, PartidaDeSimulacion, TributosSimuladosDto } from '../contratos/registro-analisis-tributos.js';
import type { TributosEstimadosDto } from '../contratos/registro-tributos.js';
import { separarTotalConIgv, type TipoDeComprobante } from '../contratos/fiscal.js';
import { formatearSoles } from '../dinero.js';
import { ingresosDe, pedidosSinComprobante, type PedidoDelPeriodo } from './estimacion.js';
import { liquidar } from './liquidacion.js';
import { cifraDe, type EntradaDelMes } from './mes.js';
import { baseDeLaProyeccion, conReparos, confianzaDeProyeccion, proyectarCierre, type MesDeReferencia, type Proyeccion } from './proyeccion.js';
import type { FilaDeRegistro } from './registros.js';

// Los tres escenarios de un mes. Todos pasan por la misma `liquidar` de la declaración: solo cambian las filas que entran. Lo que no
// es un comprobante (un pedido, lo que falta del mes, lo simulado) entra como una fila aparte y nunca toca los registros.

export const SELLO_DE_PROYECCION = 'Proyección: es una referencia para prepararte, no lo que se declara. La cifra oficial es la del formulario de SUNAT.';

export type Filas = { ventas: readonly FilaDeRegistro[]; compras: readonly FilaDeRegistro[] };
export type EntradaDeEscenarios = {
  delMes: EntradaDelMes;
  estimacion: TributosEstimadosDto;
  /** Ingresos del año hasta este mes, incluido, con lo anotado. */
  acumuladoCentimos: number;
  /** La empresa no usa Pedidos: no es que falte permiso. */
  sinModuloDePedidos: boolean;
  anteriores: readonly MesDeReferencia[];
};
/** Un escenario con las filas de las que salió, para poder simular sobre él. */
export type EscenarioArmado = { dto: EscenarioDto; filas: Filas | null };
export type EscenariosDelMes = { todos: EscenarioArmado[]; vendidoCentimos: number; proyeccion: Proyeccion | null };

const NOMBRES: Record<ClaveDeEscenario, string> = { anotado: 'Con lo anotado', facturando_todo: 'Si facturas todo lo vendido', proyeccion: 'Proyección al cierre del mes' };
const CUOTA_FIJA = 'El Nuevo RUS paga una cuota fija al mes: aquí no se calcula.';

/** Una fila que suma y no es un comprobante: un pedido, lo que falta del mes o lo simulado. */
export function filaAparte(mes: string, tipo: TipoDeComprobante, baseCentimos: number, igvCentimos: number): FilaDeRegistro {
  return {
    id: '', fecha: `${mes}-01`, periodo: mes, tipo, serie: '', numero: '', contactoId: null, contacto: '', documentoTipo: null, documentoNumero: null,
    baseCentimos, igvCentimos, noGravadoCentimos: 0, totalCentimos: baseCentimos + igvCentimos, moneda: 'PEN', tipoCambioMilesimas: null, suma: true, anulado: false,
    fuente: 'comprobante', origenTipo: null, origenId: null, modifica: '', conRucDelComprador: null, proveedorEsNuevoRus: false,
  };
}
const filaDePedido = (mes: string, p: PedidoDelPeriodo) => filaAparte(mes, '01', p.totalCentimos - p.igvCentimos, p.igvCentimos);

/** La cifra de unas filas, con la tasa que toca por lo vendido en el año (lo que se agrega también cuenta para las 300 UIT). */
export function cifraCon(e: Pick<EntradaDeEscenarios, 'delMes' | 'acumuladoCentimos'>, f: Filas) {
  const { mes, politica, saldoAFavorCentimos, ventas } = e.delMes;
  const ingresosCentimos = e.acumuladoCentimos - ingresosDe(ventas) + ingresosDe(f.ventas);
  return cifraDe(liquidar(f.ventas, f.compras, politica.regimen, saldoAFavorCentimos, politica.tasaDeRentaMilesimas, { ingresosCentimos, anio: Number(mes.slice(0, 4)) }));
}

export const pedidosPorFacturar = (e: Pick<EntradaDelMes, 'pedidos' | 'comprobantes'>): PedidoDelPeriodo[] => pedidosSinComprobante(e.pedidos ?? [], e.comprobantes).filter((p) => p.totalCentimos > 0);
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Lo que puede torcer una proyección, en palabras. */
function reparosDe(e: EntradaDeEscenarios, sin: readonly PedidoDelPeriodo[]): string[] {
  const { ventas, compras, lectura, pedidos } = e.delMes;
  const sueltas = ventas.filter((f) => !f.anulado && f.origenTipo === null && f.tipo !== '07' && f.tipo !== '08').length;
  const sinCambio = [...ventas, ...compras].filter((f) => !f.suma).length;
  return [
    ...(sin.length > 0 && sueltas > 0 ? [`${cuantos(sueltas, 'venta anotada no dice', 'ventas anotadas no dicen')} de qué pedido sale: si es de uno de los pedidos sin comprobante, se está contando dos veces.`] : []),
    ...(sinCambio > 0 ? [`${cuantos(sinCambio, 'comprobante en otra moneda no suma', 'comprobantes en otra moneda no suman')}: falta su tipo de cambio.`] : []),
    ...(lectura === 'sin_acceso' ? ['No incluye las facturas del módulo Compras: no tienes acceso.'] : []),
    ...(pedidos === null && !e.sinModuloDePedidos ? ['No puedes ver los pedidos de toda la empresa: solo se cuentan las ventas anotadas.'] : []),
  ];
}

function anotado({ estimacion: t, delMes }: EntradaDeEscenarios): EscenarioArmado {
  const n = t.completitud;
  return {
    filas: t.cifra ? { ventas: delMes.ventas, compras: delMes.compras } : null,
    dto: {
      clave: 'anotado', nombre: NOMBRES.anotado, rotulo: 'Estimado', cifra: t.cifra,
      motivo: t.cifra ? null : t.estado === 'no_calcula' ? CUOTA_FIJA : `Faltan ventas por anotar: una cifra ahora saldría más baja que la real. ${n.falta.join(' ')}`,
      base: [`${cuantos(n.ventasAnotadas, 'venta anotada', 'ventas anotadas')} y ${cuantos(n.comprasAnotadas, 'compra anotada', 'compras anotadas')} con su comprobante.`],
      confianza: null, avisos: [],
    },
  };
}

const sinCifra = (clave: ClaveDeEscenario, motivo: string): EscenarioArmado => ({ filas: null, dto: { clave, nombre: NOMBRES[clave], rotulo: 'Proyección', cifra: null, motivo, base: [], confianza: null, avisos: [] } });

function facturandoTodo(e: EntradaDeEscenarios, vendido: Filas, sin: readonly PedidoDelPeriodo[]): EscenarioArmado {
  const { regimen } = e.delMes.politica;
  const anotadas = e.estimacion.completitud.ventasAnotadas;
  if (regimen === 'nrus') return sinCifra('facturando_todo', CUOTA_FIJA);
  if (e.delMes.pedidos === null) return sinCifra('facturando_todo', e.sinModuloDePedidos ? 'Tu empresa no usa Pedidos: no hay otra fuente de lo vendido que los comprobantes.' : 'No puedes ver los pedidos de toda la empresa.');
  if (anotadas === 0 && sin.length === 0) return sinCifra('facturando_todo', 'No hay ventas ni pedidos este mes.');
  const total = sin.reduce((s, p) => s + p.totalCentimos, 0);
  const reparos = reparosDe(e, sin);
  const nivel = conReparos('alta', reparos.length);
  return {
    filas: vendido,
    dto: {
      clave: 'facturando_todo', nombre: NOMBRES.facturando_todo, rotulo: 'Proyección', cifra: cifraCon(e, vendido), motivo: null,
      base: [
        `${cuantos(anotadas, 'venta anotada', 'ventas anotadas')}.`,
        sin.length > 0 ? `Más ${cuantos(sin.length, 'pedido sin comprobante', 'pedidos sin comprobante')} por ${formatearSoles(total)}, con el IGV que dice cada pedido.` : 'Todos los pedidos del mes ya tienen comprobante.',
        'Compras: solo las ya anotadas.',
      ],
      confianza: { nivel, porQue: reparos.length > 0 ? 'Sale de tus pedidos y comprobantes, pero hay algo que revisar.' : 'Sale de tus pedidos y comprobantes, sin suponer nada más.' },
      avisos: reparos,
    },
  };
}

function alCierre(e: EntradaDeEscenarios, vendido: Filas, sin: readonly PedidoDelPeriodo[], vendidoCentimos: number): { armado: EscenarioArmado; proyeccion: Proyeccion | null } {
  const { mes, hoy, politica } = e.delMes;
  const r = proyectarCierre({ mes, hoy, vendidoCentimos, igvDeLoVendidoCentimos: vendido.ventas.filter((f) => f.suma).reduce((s, f) => s + f.igvCentimos, 0), anteriores: e.anteriores });
  if (politica.regimen === 'nrus') return { armado: sinCifra('proyeccion', CUOTA_FIJA), proyeccion: r.ok ? r.proyeccion : null };
  if (!r.ok) return { armado: sinCifra('proyeccion', r.motivo), proyeccion: null };
  const p = r.proyeccion;
  const filas = { ventas: [...vendido.ventas, filaAparte(mes, '01', p.porVenderCentimos, p.igvPorVenderCentimos)], compras: [...vendido.compras, filaAparte(mes, '01', 0, p.igvPorComprarCentimos)] };
  const reparos = reparosDe(e, sin);
  const nMeses = p.mesesDeVentas.length;
  return {
    proyeccion: p,
    armado: {
      filas,
      dto: {
        clave: 'proyeccion', nombre: NOMBRES.proyeccion, rotulo: 'Proyección', cifra: cifraCon(e, filas), motivo: null, base: baseDeLaProyeccion(p, vendidoCentimos),
        confianza: {
          nivel: conReparos(confianzaDeProyeccion(p), reparos.length),
          porQue: `${p.transcurridos === 1 ? 'Va' : 'Van'} ${p.transcurridos} de ${p.diasDelMes} días y ${nMeses === 0 ? 'no hay ningún mes anterior' : `hay ${cuantos(nMeses, 'mes anterior', 'meses anteriores')}`} para comparar${reparos.length > 0 ? '; además, hay algo que revisar' : ''}.`,
        },
        avisos: reparos,
      },
    },
  };
}

export function armarEscenarios(e: EntradaDeEscenarios): EscenariosDelMes {
  const { mes, ventas, compras } = e.delMes;
  const sin = pedidosPorFacturar(e.delMes);
  const vendido: Filas = { ventas: [...ventas, ...sin.map((p) => filaDePedido(mes, p))], compras };
  const vendidoCentimos = ingresosDe(vendido.ventas);
  const { armado, proyeccion } = alCierre(e, vendido, sin, vendidoCentimos);
  return { todos: [anotado(e), facturandoTodo(e, vendido, sin), armado], vendidoCentimos, proyeccion };
}

export type PedidoDeSimulacion = { partida: PartidaDeSimulacion; ventaCentimos: number; compraCentimos: number; tasaIgvMilesimas: number };

/** «Si vendo X más y compro Y»: sobre un escenario o desde cero. No guarda nada. Los montos llevan el IGV incluido. */
export function simularTributos(e: EntradaDeEscenarios, s: PedidoDeSimulacion): TributosSimuladosDto {
  const { mes, politica } = e.delMes;
  const elegido = s.partida === 'cero' ? null : armarEscenarios(e).todos.find((x) => x.dto.clave === s.partida);
  const filas: Filas | null = politica.regimen === 'nrus' ? null : s.partida === 'cero' ? { ventas: [], compras: [] } : (elegido?.filas ?? null);
  const comun = { mes, sello: SELLO_DE_PROYECCION, partida: s.partida, ventaCentimos: s.ventaCentimos, compraCentimos: s.compraCentimos, tasaIgvMilesimas: s.tasaIgvMilesimas };
  if (!filas) return { ...comun, antes: null, conFactura: null, conBoleta: null, motivo: politica.regimen === 'nrus' ? CUOTA_FIJA : (elegido?.dto.motivo ?? 'No hay una cifra de la que partir.'), avisos: [] };
  const partes = (total: number) => separarTotalConIgv(total, s.tasaIgvMilesimas / 100);
  const venta = partes(s.ventaCentimos);
  const compra = partes(s.compraCentimos);
  const con = (tipo: TipoDeComprobante) => cifraCon(e, { ventas: [...filas.ventas, filaAparte(mes, '01', venta.baseCentimos, venta.igvCentimos)], compras: [...filas.compras, filaAparte(mes, tipo, compra.baseCentimos, compra.igvCentimos)] });
  return {
    ...comun, antes: cifraCon(e, filas), conFactura: con('01'), conBoleta: con('03'), motivo: null,
    avisos: [
      `Los montos llevan IGV incluido, al ${s.tasaIgvMilesimas / 1000} %.`,
      ...(s.compraCentimos > 0 ? ['La factura descuenta IGV si lleva tu RUC y la compra es para tu negocio. La boleta no descuenta IGV.'] : []),
    ],
  };
}
