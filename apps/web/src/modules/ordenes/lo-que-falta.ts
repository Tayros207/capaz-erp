import { sinFilasEnBlanco, validarPedido, type FormularioDePedido } from './logica.ts';

// Lo que todavía falta para confirmar, en pocas palabras y en el orden de los pasos de la hoja. Lógica pura: usa las
// mismas validaciones que el botón, así lo que dice la barra coincide con lo que se marcará al confirmar.

export function loQueFalta(f: FormularioDePedido, fecha: string, faltaPago: boolean): string[] {
  const e = validarPedido(f, fecha);
  const sinFilas = sinFilasEnBlanco(f.lineas).length === 0;
  return [
    e.cliente ? 'elegir el cliente' : '',
    sinFilas ? 'escribir qué te pide' : '',
    !sinFilas && e.lineas ? 'completar las filas del detalle' : '',
    e.entregaEl ? 'corregir la fecha de entrega' : '',
    faltaPago ? 'elegir cómo paga' : '',
  ].filter(Boolean);
}
