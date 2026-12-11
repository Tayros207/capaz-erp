import { rucEsValido } from '@capaz/shared';
import { claveDeNumero, comprobanteDe, type FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { separarComprobante, type FilaRapida } from './filas.ts';

// Antes de anotar una compra, ¿ya está esa factura en Compras? Si está con el mismo proveedor, anotarla aquí la reemplaza en el
// registro (cuenta una sola vez, con lo que se anote); si es de otro proveedor, las dos contarían: se avisa para que se corrija.

export type FacturaParecida = {
  /** La fila del registro que viene de Compras. */
  factura: FilaDeRegistro;
  /** El proveedor elegido es el de esa factura (por su contacto o por su RUC). */
  mismoProveedor: boolean;
};

/** La factura de Compras con esa serie y número (sin ceros) que todavía cuenta en el registro, si la hay. */
export function facturaParecida(fila: Pick<FilaRapida, 'comprobante' | 'tercero'>, registro: readonly FilaDeRegistro[]): FacturaParecida | null {
  const escrito = separarComprobante(fila.comprobante);
  const clave = escrito && claveDeNumero(escrito);
  if (!clave) return null;
  const factura = registro.find((r) => r.fuente === 'compras' && !r.anulado && claveDeNumero(r) === clave);
  if (!factura) return null;
  const t = fila.tercero;
  const mismoRuc = !!t?.detalle && rucEsValido(t.detalle) && factura.documentoTipo === 'ruc' && factura.documentoNumero === t.detalle;
  return { factura, mismoProveedor: !!t && (t.id === factura.contactoId || mismoRuc) };
}

/** Lo que se le dice a la persona mientras escribe. */
export function avisoDeParecida({ factura, mismoProveedor }: FacturaParecida): { tono: 'info' | 'aviso'; texto: string } {
  const numero = comprobanteDe(factura);
  return mismoProveedor
    ? { tono: 'info', texto: `${numero} ya está en Compras: al anotarla aquí cuenta una sola vez, con lo que anotes.` }
    : { tono: 'aviso', texto: `En Compras, ${numero} es de ${factura.contacto}. Si es la misma factura, elige ese proveedor para que no cuente dos veces.` };
}

/** Lo que se le dice después de anotarla, cuando ya reemplazó a la de Compras. */
export const avisoDeReemplazo = (factura: FilaDeRegistro): string => `${comprobanteDe(factura)} ya estaba en Compras: ahora cuenta una sola vez, con lo que anotaste.`;
