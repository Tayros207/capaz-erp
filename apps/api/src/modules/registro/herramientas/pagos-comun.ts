import { sql } from 'drizzle-orm';
import { rechazo, type PagoDto } from '@capaz/shared';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import type { CuentaParaPagar } from '../domain/cuentas-de-proveedor.js';
import type { RechazadaDePago } from '../domain/regla.js';
import type { ConfigDePagos } from '../repositories/pagos-config.repository.js';
import type { CuentaConProveedor } from '../repositories/cuentas-de-proveedor.repository.js';
import { verPago } from '../repositories/pagos.repository.js';
import { aPagoDto } from './pagos-mapeo.js';

// Lo que comparten las herramientas de pagos a proveedores.

export const ID_DE_PAGO_DE_EJEMPLO = '0192f0c4-7b1e-7000-8000-0000000000a1';
export const ID_DE_CUENTA_DE_EJEMPLO = '0192f0c4-7b1e-7000-8000-0000000000b1';
export const ID_DE_PROVEEDOR_DE_EJEMPLO = '0192f0c4-7b1e-7000-8000-0000000000c1';

export const noExistePago = () => rechazo('no_encontrado', 'No existe ese pago.');
export const noExisteCuenta = () => rechazo('no_encontrado', 'No existe esa cuenta de proveedor.');

/** La cuenta como la ven las reglas del dominio. */
export const comoCuentaParaPagar = (c: CuentaConProveedor | null): CuentaParaPagar | null =>
  c ? { id: c.id, proveedorId: c.proveedorId, moneda: c.moneda as CuentaParaPagar['moneda'], estado: c.estado as CuentaParaPagar['estado'] } : null;

/** El pago ya guardado, listo para responder (quien lo acaba de guardar puede verlo, sea cual sea su alcance). */
export async function pagoComoDto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, config: ConfigDePagos): Promise<PagoDto> {
  const f = await verPago(tx, ctx, id, null);
  if (!f) throw new Error('El pago guardado no se pudo leer.');
  return aPagoDto(f, config);
}

/** `now()` de la base, para las marcas de tiempo de un cambio de estado. */
export const sqlAhora = () => sql`now()`;

/** Una regla de los pagos que no pasó, como respuesta de herramienta. */
export const rechazoDePago = (r: RechazadaDePago) => rechazo(r.codigo, r.mensaje);
