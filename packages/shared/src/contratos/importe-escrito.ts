import { z } from 'zod';
import { importeCorresponde } from '../dinero.js';

// El importe que la persona escribió en una línea de pedido. El unitario solo guarda tres decimales, así que con muchas
// unidades (850 a S/ 70.00 → 0.082) cantidad × unitario no vuelve a dar lo acordado: entonces manda el importe.

export const importeEscritoShape = {
  /** Opcional (céntimos). Si no llega, el importe es cantidad × precio unitario. */
  importeCentimos: z.number().int().safe().min(0, { error: 'El importe no puede ser negativo.' }).optional(),
};

type ConImporte = { cantidadMilesimas: number; precioUnitarioMilesimas?: number | undefined; importeCentimos?: number | undefined };

export const importeEscritoValido = (l: ConImporte): boolean =>
  l.importeCentimos === undefined || (l.precioUnitarioMilesimas !== undefined && importeCorresponde(l.cantidadMilesimas, l.precioUnitarioMilesimas, l.importeCentimos));

export const IMPORTE_NO_CORRESPONDE = { error: 'El importe no corresponde a la cantidad y el precio unitario de la línea.', path: ['importeCentimos'] };
