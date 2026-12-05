import type { Conector, CuentaMcp, ServidorMcp, Yo } from '@capaz/shared';
import type { TonoDeInsignia } from '../../shared/ui/insignia.tsx';

// Lógica pura de «Mis conexiones», la vuelta del inicio de sesión y la administración. Sin React.

export type EstadoDeMiConexion = 'sin_activar' | 'servidor_apagado' | 'sin_conectar' | CuentaMcp['estado'];

export function estadoDeMiConexion(s: ServidorMcp): EstadoDeMiConexion {
  if (s.id === null) return 'sin_activar';
  if (s.estado === 'apagado') return 'servidor_apagado';
  return s.miCuenta ?? 'sin_conectar';
}

export type FichaDeConexion = { insignia: string; tono: TonoDeInsignia; texto: string; boton: string | null };

const FICHAS: Record<EstadoDeMiConexion, FichaDeConexion> = {
  sin_activar: { insignia: 'Sin activar', tono: 'neutro', texto: 'Tu empresa todavía no activó este servicio.', boton: null },
  servidor_apagado: { insignia: 'Apagado', tono: 'neutro', texto: 'Tu empresa apagó este servicio: por ahora no se puede usar.', boton: null },
  sin_conectar: { insignia: 'Sin conectar', tono: 'info', texto: 'Todavía no conectaste tu cuenta.', boton: 'Conectar mi cuenta' },
  pendiente: { insignia: 'Falta terminar', tono: 'aviso', texto: 'Empezaste a conectar, pero no terminaste de dar el permiso.', boton: 'Terminar de conectar' },
  activa: { insignia: 'Conectada', tono: 'exito', texto: 'El asistente puede usar tu cuenta cuando se lo pidas.', boton: null },
  reconectar: { insignia: 'Vuelve a conectar', tono: 'peligro', texto: 'La conexión venció o se retiró el permiso. Vuelve a conectarla para seguir usándola.', boton: 'Volver a conectar' },
  desactivada: { insignia: 'Desactivada', tono: 'aviso', texto: 'Tu conexión está desactivada. Vuelve a conectarla para usarla.', boton: 'Volver a conectar' },
};

export const fichaDeConexion = (estado: EstadoDeMiConexion): FichaDeConexion => FICHAS[estado];

/** Cuando por ahora no se puede usar nada (apagado en el servidor o en la empresa): sin botones que fallen. */
export const fichaEnPausa = (tieneCuenta: boolean): FichaDeConexion => ({
  insignia: 'No disponible',
  tono: 'neutro',
  texto: tieneCuenta ? 'Tu cuenta sigue guardada, pero por ahora no se puede usar. Puedes quitarla cuando quieras.' : 'Por ahora no se puede conectar.',
  boton: null,
});

/** Quitar lo propio se puede siempre que haya algo que quitar, aunque la plataforma esté apagada. */
export const puedeQuitar = (s: ServidorMcp): boolean => s.id !== null && s.miCuenta !== null;

/** El sitio (`host`) de una dirección, o el texto tal cual si no se entiende. */
export function sitioDe(direccion: string): string {
  try {
    return new URL(direccion).host;
  } catch {
    return direccion;
  }
}

const DE_ESTA_MAQUINA: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * A dónde se mandaría el navegador, o `null` si no es una dirección en la que se pueda confiar: solo `https` (y `http`
 * en la propia máquina, para desarrollo). Nunca `javascript:` ni otro esquema, venga de donde venga.
 */
export function destinoDeInicioDeSesion(direccion: string): { href: string; sitio: string } | null {
  let url: URL;
  try {
    url = new URL(direccion);
  } catch {
    return null;
  }
  const local = url.protocol === 'http:' && DE_ESTA_MAQUINA.has(url.hostname);
  if (url.protocol !== 'https:' && !local) return null;
  return url.username || url.password ? null : { href: url.href, sitio: url.host };
}

export type Retorno = { state: string; code?: string; iss?: string; error?: string };

/** Lo que trae la dirección al volver del inicio de sesión; `null` si no hay nada que terminar. */
export function leerRetorno(busqueda: string): Retorno | null {
  const p = new URLSearchParams(busqueda);
  const state = p.get('state');
  if (!state) return null;
  const retorno: Retorno = { state };
  for (const k of ['code', 'iss', 'error'] as const) {
    const v = p.get(k);
    if (v) retorno[k] = v;
  }
  return retorno;
}

export const TITULO_APAGADO_EN_SERVIDOR = 'Todavía no está disponible';
export const AVISO_APAGADO_EN_SERVIDOR =
  'Las conexiones con Notion y otros servicios todavía no están encendidas en Capaz. No es un error tuyo: las tiene que encender quien administra Capaz. Mientras tanto no se puede conectar ni consultar.';

export function mensajeDeFalloDeConexion(codigo: string, mensaje: string): string {
  if (codigo === 'apagado') return AVISO_APAGADO_EN_SERVIDOR;
  if (codigo === 'modulo_no_disponible') return `${mensaje} Pide a tu administrador que lo revise.`;
  return mensaje || 'No se pudo completar. Inténtalo de nuevo.';
}

export const puedeAdministrar = (yo: Pick<Yo, 'permisos' | 'empresa'> | null): boolean =>
  !!yo && yo.permisos.includes('mcp:administrar') && (yo.empresa?.rol === 'owner' || yo.empresa?.rol === 'admin');

/** El interruptor de la empresa: solo está apagado si alguien lo apagó (sin conexión creada, está encendido). */
export const empresaEncendida = (conectores: readonly Pick<Conector, 'codigo' | 'estado'>[]): boolean => conectores.find((c) => c.codigo === 'mcp')?.estado !== 'desactivada';
export const hayConexionCreada = (conectores: readonly Pick<Conector, 'codigo' | 'estado'>[]): boolean => (conectores.find((c) => c.codigo === 'mcp')?.estado ?? null) !== null;

/** Qué podrá hacer el asistente, en una frase, antes de pedir el permiso. */
export const queHaraElAsistente = (nombre: string): string =>
  `El asistente podrá consultar en ${nombre} lo que tú puedes ver ahí y proponer cambios, que solo se hacen si tú los apruebas en pantalla.`;

export const textoDeConsentimiento = (nombre: string): string =>
  `Acepto que el asistente lea contenido de ${nombre} con mi cuenta y que ese contenido pase por el proveedor de inteligencia artificial del asistente.`;

export const NOTA_AL_QUITAR = 'Quitar tu cuenta aquí borra el acceso guardado en Capaz, pero no retira el permiso dentro de la plataforma. Para retirarlo del todo, entra a la plataforma y quita ahí el acceso de «Capaz ERP».';
