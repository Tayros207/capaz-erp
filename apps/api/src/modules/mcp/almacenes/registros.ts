import { CifradoInvalido } from '../../../core/conectores/cifrado.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import type { AlmacenDeRegistros, RegistroDeCliente } from '../cliente/registro.js';
import { aadDeRegistro } from '../domain/reglas-oauth.js';
import * as repo from '../repositories/registros.js';
import type { ServicioMcp } from '../servicio.js';

// `AlmacenDeRegistros` sobre `core.mcp_registros`, cifrado (puede traer `client_secret`). Guardar va en una transacción
// propia: el registro ya existe en el emisor aunque la conexión falle después, y registrarse otra vez deja huérfanas
// las conexiones anteriores.

export function almacenDeRegistros(s: ServicioMcp, ctx: ContextoDeEmpresa, servidorId: string, tx: Transaccion): AlmacenDeRegistros {
  const aad = (emisor: string) => aadDeRegistro(ctx.empresaId, servidorId, emisor);
  return {
    async leer(emisor, redirectUri) {
      const cifrado = await repo.leerRegistroCifrado(tx, servidorId, emisor, redirectUri);
      if (cifrado === null) return null;
      try {
        return JSON.parse(s.exigirCifrador().descifrar(cifrado, aad(emisor))) as RegistroDeCliente;
      } catch (error) {
        // Ilegible (clave rotada o fila alterada): se registra de nuevo y lo reemplaza.
        if (error instanceof CifradoInvalido) return null;
        throw error;
      }
    },
    async guardar(r) {
      const { cifrado, version } = s.exigirCifrador().cifrar(JSON.stringify(r), aad(r.emisor));
      const fila = { servidorId, emisor: r.emisor, redirectUri: r.redirectUri, origen: r.origen, registroCifrado: cifrado, claveVersion: version };
      await s.enOtraTransaccion(ctx, (otra) => repo.guardarRegistroCifrado(otra, fila));
    },
  };
}
