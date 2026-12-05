import { and, eq } from 'drizzle-orm';
import type { Consumidor } from '../../core/eventos/tipos.js';
import { borradores } from '../../db/esquema/core-automatizaciones.js';
import type { ContextoDeEmpresa } from '../../infra/database/con-empresa.js';
import * as autorizaciones from './repositories/autorizaciones.js';
import { EMPRESA, limitarEsperaDeCandados } from './repositories/comun.js';
import * as cuentas from './repositories/cuentas.js';
import type { ServicioMcp } from './servicio.js';

// Quien sale de la empresa no deja credenciales atrás. Se borra con la transacción de la aplicación y a SU nombre (las
// políticas `solo_propias` no dejan a nadie más), sin abrir estas tablas a la plataforma.

export async function purgarPersona(s: ServicioMcp, quien: ContextoDeEmpresa): Promise<void> {
  // El relevo ya retiene una conexión (la de su transacción) y esto pide otra: va con cupo, como toda segunda conexión del
  // módulo. Sin lugar, falla y el relevo la reintenta más tarde (borrar lo de alguien dos veces no hace daño).
  const soltar = s.simultaneas.tomar(quien.empresaId, quien.usuarioId);
  if (!soltar) throw new Error('Hay llamadas a servicios externos en curso: la purga se reintenta más tarde.');
  try {
    await s.enOtraTransaccion(quien, async (tx) => {
      await limitarEsperaDeCandados(tx);
      await autorizaciones.borrarTodasMias(tx, quien);
      await cuentas.borrarTodasMias(tx, quien);
      // Las escrituras que tenía por aprobar llevan contenido de su cuenta y nadie más puede verlas.
      await tx.delete(borradores).where(and(eq(borradores.tenantId, EMPRESA), eq(borradores.herramienta, 'mcp_ejecutar'), eq(borradores.propuestoPor, quien.usuarioId)));
    });
  } finally {
    soltar();
  }
}

/** Es del núcleo: se purga aunque la empresa no tenga (o ya no tenga) el módulo. */
export const consumidorDePurga = (s: ServicioMcp): Consumidor => ({
  nombre: 'mcp_miembro_quitado',
  modulo: 'core',
  evento: 'miembro.quitado',
  manejar: (e, ctx) => purgarPersona(s, { empresaId: ctx.empresaId, usuarioId: (e.carga as { id: string }).id }),
});
