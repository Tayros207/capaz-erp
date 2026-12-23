import type { FilaDeRegistro } from './registros.js';
import { PORCENTAJE_DE_BOLETAS, uitDe, UIT_TOPE_DE_BOLETAS } from './parametros.js';
import { daCreditoFiscal, pideRucDelComprador, sustentoDeCompra, type MotivoDeSustento } from './sustento.js';

// Las boletas y tickets de compra de un año: cuáles sustentan gasto y cuánto queda del tope. Lógica pura.

export type ResumenDeBoletas = {
  cantidad: number;
  totalCentimos: number;
  sustentan: { cantidad: number; totalCentimos: number };
  /** Las que no sustentan, contadas por el motivo. */
  noSustentan: Array<{ motivo: MotivoDeSustento; cantidad: number; totalCentimos: number }>;
  /** Lo anotado con comprobantes que sí dan gasto, sin IGV: de aquí sale el 6 %. */
  baseDelTopeCentimos: number;
  topeCentimos: number;
  /** `true` si lo que manda es el límite de 200 UIT y no el 6 %. */
  topePorUit: boolean;
  quedaCentimos: number;
  excesoCentimos: number;
  /** Cuánto del tope se usó, en porcentaje entero; `null` si no hay tope que medir. */
  usadoPorcentaje: number | null;
  uitAnio: number;
  uitDelAnio: boolean;
};

const importe = (f: FilaDeRegistro) => (f.suma ? f.totalCentimos : 0);
const sustentoDe = (f: FilaDeRegistro) => sustentoDeCompra({ tipo: f.tipo, conRucDelComprador: f.conRucDelComprador, proveedorEsNuevoRus: f.proveedorEsNuevoRus });

/**
 * `compras`: el registro de compras del año. La base del 6 % se cuenta sin el IGV que ya se descuenta: es la lectura prudente (da un tope
 * menor); si el contador la toma con IGV, el tope sube.
 */
export function resumirBoletas(compras: readonly FilaDeRegistro[], anio: number): ResumenDeBoletas {
  const vivas = compras.filter((f) => !f.anulado);
  const boletas = vivas.filter((f) => pideRucDelComprador(f.tipo));
  const base = Math.max(0, vivas.filter((f) => f.suma && daCreditoFiscal(f.tipo)).reduce((s, f) => s + f.baseCentimos + f.noGravadoCentimos, 0));
  const uit = uitDe(anio);
  const porcentual = Math.floor((base * PORCENTAJE_DE_BOLETAS) / 100);
  const maximo = UIT_TOPE_DE_BOLETAS * uit.centimos;
  const tope = Math.min(porcentual, maximo);
  const buenas = boletas.filter((f) => sustentoDe(f).clase === 'gasto_con_tope');
  const usado = buenas.reduce((s, f) => s + importe(f), 0);
  const malas = new Map<MotivoDeSustento, { cantidad: number; totalCentimos: number }>();
  for (const f of boletas) {
    const s = sustentoDe(f);
    if (s.clase === 'gasto_con_tope') continue;
    const m = malas.get(s.motivo) ?? { cantidad: 0, totalCentimos: 0 };
    malas.set(s.motivo, { cantidad: m.cantidad + 1, totalCentimos: m.totalCentimos + importe(f) });
  }
  return {
    cantidad: boletas.length,
    totalCentimos: boletas.reduce((s, f) => s + importe(f), 0),
    sustentan: { cantidad: buenas.length, totalCentimos: usado },
    noSustentan: [...malas].map(([motivo, m]) => ({ motivo, ...m })),
    baseDelTopeCentimos: base,
    topeCentimos: tope,
    topePorUit: porcentual > maximo,
    quedaCentimos: Math.max(0, tope - usado),
    excesoCentimos: Math.max(0, usado - tope),
    usadoPorcentaje: tope === 0 ? (usado > 0 ? 100 : null) : Math.floor((usado * 100) / tope),
    uitAnio: uit.anio,
    uitDelAnio: uit.delAnio,
  };
}
