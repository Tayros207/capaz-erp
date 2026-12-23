import type { TributosAcumuladosDto, BoletasDeCompraResumenDto } from '@capaz/shared';
import type { TonoDeInsignia } from '../../../shared/ui/insignia.tsx';

// Textos y colores de «Tributos». Las cifras vienen hechas del servidor: aquí no se calcula nada.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «19 de enero de 2027». */
export function diaEnPalabras(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number];
  return `${d} de ${MESES[m - 1]} de ${a}`;
}

/** Desde qué parte del tope se avisa: la misma que usa «Mi día». */
export const tonoDelTope = (porcentaje: number): TonoDeInsignia => (porcentaje >= 100 ? 'peligro' : porcentaje >= 80 ? 'aviso' : 'neutro');

export type FilaDeTope = { clave: string; titulo: string; usadoCentimos: number; topeCentimos: number; porcentaje: number; nota: string };

/** El año contra cada tope que tiene el régimen. */
export function topesDelAnio(a: TributosAcumuladosDto): FilaDeTope[] {
  const filas: FilaDeTope[] = [];
  if (a.tope300Uit) filas.push({ clave: '300uit', titulo: 'Ventas hasta 300 UIT', usadoCentimos: a.ingresosCentimos, topeCentimos: a.tope300Uit.topeCentimos, porcentaje: a.tope300Uit.usadoPorcentaje, nota: 'Pasado este monto, la renta deja de ser 1 %.' });
  if (a.topeDeIngresos) filas.push({ clave: 'ventas', titulo: 'Ventas del año', usadoCentimos: a.ingresosCentimos, topeCentimos: a.topeDeIngresos.topeCentimos, porcentaje: a.topeDeIngresos.usadoPorcentaje, nota: 'Pasado este monto, hay que cambiar de régimen.' });
  if (a.topeDeCompras) filas.push({ clave: 'compras', titulo: 'Compras del año', usadoCentimos: a.comprasCentimos, topeCentimos: a.topeDeCompras.topeCentimos, porcentaje: a.topeDeCompras.usadoPorcentaje, nota: 'Tu régimen también limita lo que compras.' });
  return filas;
}

/** Las boletas de compra contra su tope del 6 %; `null` si el gasto no cambia la renta del régimen. */
export function topeDeBoletas(b: BoletasDeCompraResumenDto): FilaDeTope | null {
  if (!b.elGastoCambiaLaRenta) return null;
  const porcentaje = b.usadoPorcentaje ?? (b.sustentan.totalCentimos > 0 ? 100 : 0);
  const fuera = b.cantidad - b.sustentan.cantidad;
  return {
    clave: 'boletas', titulo: 'Boletas de compra que sirven como gasto', usadoCentimos: b.sustentan.totalCentimos, topeCentimos: b.topeCentimos, porcentaje,
    nota: `${b.topePorUit ? 'El tope es de 200 UIT.' : 'El tope es el 6 % de lo comprado con factura.'}${fuera > 0 ? ` ${fuera} ${fuera === 1 ? 'boleta no sirve' : 'boletas no sirven'} como gasto.` : ''}`,
  };
}
