import type { EntradaDe } from '@capaz/shared';
import { llamarUnaVez } from '../../core/externo/llamar-una-vez.ts';
import { CLAVE_MCP } from '../../core/externo/servidores.ts';
import { llamar, llamarConfirmando, llamarConfirmandoCon } from '../../shared/api/herramientas.ts';
import { confirmar } from '../../shared/ui/confirmar.ts';

// Llamadas de las pantallas de conexiones. Lo que sale a la otra plataforma no se reintenta solo (`llamarUnaVez`).

export const CLAVE_CUENTAS = [...CLAVE_MCP, 'cuentas'] as const;
export const CLAVE_OPERACIONES = [...CLAVE_MCP, 'operaciones'] as const;
export const CLAVE_INTERRUPTOR = [...CLAVE_MCP, 'interruptor'] as const;
export const CLAVE_SERVIDOR_ENCENDIDO = [...CLAVE_MCP, 'servidor-encendido'] as const;

export const listarCuentas = () => llamar('mcp_cuentas_listar', {});
export const conectarCuenta = (servidorId: string) => llamarUnaVez('mcp_cuenta_conectar', { servidorId, consentimiento: true });
export const completarCuenta = (retorno: EntradaDe<'mcp_cuenta_completar'>['retorno']) => llamarUnaVez('mcp_cuenta_completar', { retorno });
export const quitarCuenta = (servidorId: string) => llamar('mcp_cuenta_quitar', { servidorId });

export const activarServidor = (catalogo: string) => llamar('mcp_servidor_activar', { catalogo });
export const editarServidor = (args: EntradaDe<'mcp_servidor_editar'>) => llamar('mcp_servidor_editar', args);
// Crítica: el servidor averigua dónde se iniciará sesión y la persona lo ve antes de guardar.
export const agregarServidor = (args: EntradaDe<'mcp_servidor_agregar'>) =>
  llamarConfirmando('mcp_servidor_agregar', args, { titulo: 'Agregar esta plataforma', textoConfirmar: 'Sí, agregar', peligroso: true });

export const listarOperaciones = (servidorId: string) => llamar('mcp_operaciones_listar', { servidorId, refrescar: false });
export const actualizarOperaciones = (servidorId: string) => llamarUnaVez('mcp_operaciones_listar', { servidorId, refrescar: true });
export const revisarOperacion = (args: EntradaDe<'mcp_operacion_revisar'>) => llamar('mcp_operacion_revisar', args);

// ---- El interruptor de la empresa (la «conexión» `mcp`) ----

export const listarConectores = () => llamar('conectores_listar', {});
export const apagarConexion = () => llamar('conexion_desactivar', { conector: 'mcp' });

/** Deja la conexión de la empresa creada y activa. Es crítica: la persona ve lo que dice el servidor y lo que pasará. */
export const crearOEncenderConexion = (titulo: string, textoConfirmar: string, explicacion: string) =>
  llamarConfirmandoCon('conexion_configurar', { conector: 'mcp', configuracion: {} }, (resumen) => confirmar(titulo, `${explicacion}\n\n${resumen}`, { textoConfirmar }));

/**
 * ¿Están encendidas las conexiones en ESTE servidor? Se mira el documento público con que Capaz se presenta a las
 * plataformas: con las conexiones apagadas no existe. Sirve para avisar antes de que alguien intente conectar.
 */
export async function estadoEnElServidor(enviar: typeof fetch = fetch): Promise<'encendido' | 'apagado' | 'desconocido'> {
  try {
    const r = await enviar('/api/v1/mcp/cliente-oauth.json', { method: 'GET', cache: 'no-store' });
    if (r.ok) return 'encendido';
    return r.status === 404 ? 'apagado' : 'desconocido';
  } catch {
    return 'desconocido';
  }
}
