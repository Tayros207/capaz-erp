import type { ContextoDeEmpresa, Transaccion } from '../../infra/database/con-empresa.js';
import { almacenDeCredenciales } from './almacenes/credenciales.js';
import { conConexionMcp, type ConexionMcp } from './cliente/cliente-mcp.js';
import { refrescarCredenciales } from './cliente/oauth.js';
import { ProveedorDeToken } from './cliente/tokens.js';
import type { ServicioMcp } from './servicio.js';
import type { ServidorListo } from './servidor-listo.js';

/**
 * Abre una conexión con la cuenta de la persona, corre `fn` y la cierra. Los hosts permitidos del servidor resuelto
 * valen tanto para hablar con él como para refrescar el acceso. Ojo: antes de llegar aquí la transacción de la
 * herramienta NO debe haber tocado la fila de la cuenta (el refresco la bloquea desde otra conexión).
 */
export function conCuenta<T>(
  s: ServicioMcp,
  ctx: ContextoDeEmpresa,
  tx: Transaccion,
  d: { servidor: ServidorListo; cuentaId: string },
  fn: (c: ConexionMcp) => Promise<T>,
): Promise<T> {
  const { resuelto, emisor } = d.servidor;
  const red = s.red(resuelto.hostsPermitidos);
  const proveedor = new ProveedorDeToken({
    almacen: almacenDeCredenciales(s, ctx, { cuentaId: d.cuentaId, tx, emisorEsperado: emisor }),
    servidorUrl: resuelto.url.href,
    refrescar: (c) => refrescarCredenciales(c, red, { tiempoMs: s.tiempoMs }),
  });
  const servidor = { url: resuelto.url, hostsPermitidos: resuelto.hostsPermitidos, version: resuelto.version };
  return conConexionMcp({ servidor, red: { permitirLocales: s.permitirLocales }, autenticacion: proveedor, tiempoMs: s.tiempoMs }, fn);
}
