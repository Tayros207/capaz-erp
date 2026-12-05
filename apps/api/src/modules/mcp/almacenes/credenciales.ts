import { CifradoInvalido } from '../../../core/conectores/cifrado.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { ErrorMcp } from '../cliente/errores.js';
import type { CredencialesMcp } from '../cliente/oauth.js';
import type { AlmacenDeCredenciales, CredencialesVersionadas } from '../cliente/tokens.js';
import { aadDeCuenta } from '../domain/reglas-oauth.js';
import { esEsperaDeCandado, limitarEsperaDeCandados } from '../repositories/comun.js';
import * as cuentas from '../repositories/cuentas.js';
import type { ServicioMcp } from '../servicio.js';

// `AlmacenDeCredenciales` sobre `core.mcp_cuentas`. Las credenciales van cifradas con el contexto empresa + persona +
// cuenta: una fila copiada a otra cuenta, persona o empresa no se descifra. El refresco corre bajo el candado de la
// fila en una transacción PROPIA que se confirma antes de usar lo nuevo.

export type DatosDelAlmacen = {
  cuentaId: string;
  /** La transacción de la herramienta: solo para LEER, sin candado. */
  tx: Transaccion;
  /** El emisor que hoy le corresponde al servidor (catálogo o fijado). Credenciales de otro no se usan. */
  emisorEsperado: string | null;
};

/** El texto cifrado de unas credenciales, ligado a su cuenta, persona y empresa. */
export function cifrarCredenciales(s: ServicioMcp, ctx: ContextoDeEmpresa, cuentaId: string, c: CredencialesMcp) {
  const { cifrado, version } = s.exigirCifrador().cifrar(JSON.stringify(c), aadDeCuenta(ctx.empresaId, ctx.usuarioId, cuentaId));
  return { cifrado, claveVersion: version, alcance: c.alcance, accesoExpiraEn: c.expiraEn === null ? null : new Date(c.expiraEn) };
}

function descifrar(s: ServicioMcp, ctx: ContextoDeEmpresa, d: DatosDelAlmacen, fila: cuentas.FilaDeCuenta | undefined): CredencialesVersionadas | null {
  if (!fila || fila.estado !== 'activa' || !fila.credencialesCifradas) return null;
  let credenciales: CredencialesMcp;
  try {
    credenciales = JSON.parse(s.exigirCifrador().descifrar(fila.credencialesCifradas, aadDeCuenta(ctx.empresaId, ctx.usuarioId, fila.id))) as CredencialesMcp;
  } catch (error) {
    if (error instanceof CifradoInvalido) throw new ErrorMcp('cuenta_por_reconectar', 'credencial_ilegible');
    throw error;
  }
  if (d.emisorEsperado !== null && credenciales.metadatos.emisor !== d.emisorEsperado) throw new ErrorMcp('cuenta_por_reconectar', 'otro_emisor');
  return { credenciales, version: fila.versionCredencial };
}

/** Un código corto, sin secretos, con la forma que acepta `ultimo_error`. */
const motivoSeguro = (m: string): string => m.toLowerCase().replace(/[^a-z_]/g, '_').slice(0, 60) || 'refresco_rechazado';

export function almacenDeCredenciales(s: ServicioMcp, ctx: ContextoDeEmpresa, d: DatosDelAlmacen): AlmacenDeCredenciales {
  /** La versión que se vio bajo el candado: a eso (y solo a eso) se le puede pedir reconectar. */
  let vista: number | null = null;
  return {
    clave: `${ctx.empresaId}:${ctx.usuarioId}:${d.cuentaId}`,
    leer: async () => descifrar(s, ctx, d, await cuentas.buscarMia(d.tx, ctx, d.cuentaId)),
    bajoCandado: (fn) =>
      s.enOtraTransaccion(ctx, async (tx) => {
        await limitarEsperaDeCandados(tx);
        const fila = await cuentas.buscarMia(tx, ctx, d.cuentaId, true).catch((error: unknown) => {
          throw esEsperaDeCandado(error) ? new ErrorMcp('tiempo_agotado', 'candado') : error;
        });
        const vigente = descifrar(s, ctx, d, fila);
        vista = vigente?.version ?? null;
        const nuevas = await fn(vigente);
        if (!nuevas) return vigente;
        const version = await cuentas.guardarRefresco(tx, ctx, d.cuentaId, fila!.versionCredencial, cifrarCredenciales(s, ctx, d.cuentaId, nuevas));
        if (version === null) throw new ErrorMcp('cuenta_sin_conectar', 'cambio_en_curso');
        return { credenciales: nuevas, version };
      }),
    marcarParaReconectar: (motivo) =>
      s.enOtraTransaccion(ctx, async (tx) => {
        await limitarEsperaDeCandados(tx);
        await cuentas.marcarReconectar(tx, ctx, d.cuentaId, vista, motivoSeguro(motivo));
      }),
  };
}
