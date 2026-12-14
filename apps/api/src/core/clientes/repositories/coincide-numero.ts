import { or, sql, type SQL } from 'drizzle-orm';
import { clientes } from '../../../db/esquema/core-maestros.js';

/**
 * El cliente o proveedor cuyo documento o teléfono (el suyo o el de uno de sus contactos) contiene esas cifras.
 * Los teléfonos se comparan solo por sus cifras: da igual cómo se anotaron. La usa también Pedidos.
 */
export function coincideConNumero(cifras: string): SQL {
  // Un celular escrito con el código del Perú se busca sin él (ningún RUC empieza en 51).
  const telefono = `%${cifras.length === 11 && cifras.startsWith('51') ? cifras.slice(2) : cifras}%`;
  return or(
    sql`${clientes.documentoNumero} like ${`%${cifras}%`}`,
    sql`regexp_replace(coalesce(${clientes.telefono}, ''), '[^0-9]', '', 'g') like ${telefono}`,
    sql`exists (select 1 from core.cliente_contactos k where k.tenant_id = ${clientes.tenantId} and k.cliente_id = ${clientes.id} and regexp_replace(coalesce(k.telefono, ''), '[^0-9]', '', 'g') like ${telefono})`,
  )!;
}
