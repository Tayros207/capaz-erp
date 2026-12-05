import type { FilaDeHoja, Hoja } from '../../shared/formato/xlsx/libro.ts';
import { leerCsvPropio } from '../../shared/formato/xlsx/leer-csv.ts';
import { notasDeHoja } from '../../shared/formato/xlsx/notas.ts';
import { textoDelPeriodo, type RangoDeDias } from './logica.ts';

// La hoja de Indicadores, a partir del CSV que entrega el servidor (así vale su permiso y queda registrada la descarga).

/** `1234.50` → 123450. */
const centimos = (texto: string): number => Math.round(Number(texto) * 100);

export function hojasDeIndicadores(csv: string, empresa: string, periodo: RangoDeDias, ahora: Date = new Date()): Hoja[] {
  const filas: FilaDeHoja[] = [];
  let modulo = '';
  for (const [de = '', indicador = '', valor = '', unidad = ''] of leerCsvPropio(csv).slice(1)) {
    if (de !== modulo) filas.push({ seccion: (modulo = de) });
    filas.push([indicador, unidad === 'soles' ? null : Number(valor), unidad === 'soles' ? centimos(valor) : null]);
  }
  return [{
    nombre: 'Indicadores',
    titulo: 'Indicadores',
    notas: notasDeHoja(empresa, `Periodo: ${textoDelPeriodo(periodo)}`, ahora),
    sinFiltro: true,
    columnas: [{ titulo: 'Indicador', tipo: 'texto', ancho: 60 }, { titulo: 'Cantidad', tipo: 'entero', ancho: 14 }, { titulo: 'Monto', tipo: 'soles', ancho: 18 }],
    filas,
  }];
}
