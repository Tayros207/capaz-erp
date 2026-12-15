import { abrirSesion, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import type { AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { confirmando, datosDe, diaMas } from './pruebas-de-registro.js';

// Ayudantes de las pruebas de los pagos a proveedores (solo las importan los `*.int.spec.ts`).

/** El pool de pruebas, sin importar `pg` aquí (solo `infra/database` y las pruebas lo importan). */
type Pool = Parameters<typeof comoEmpresa>[0];

export const NUMERO_DE_CUENTA = '19412345670123';
export const ULTIMOS_4 = '0123';

export type Equipo = { empresa: string; dueno: Sesion; beto: Sesion; carla: Sesion; lector: Sesion };

/** Una empresa con su dueña, dos personas más con acceso completo a Dinero y una con acceso solo de lectura. */
export async function crearEquipo(app: AppDePruebas, nombre: string): Promise<Equipo> {
  const [dueno, beto, carla, lector] = await Promise.all(['Dueña', 'Beto', 'Carla', 'Lector'].map((n) => abrirSesion(app, `${n} ${nombre}`)));
  const empresa = await crearEmpresa(dueno!, nombre);
  await agregarMiembro(app, empresa, beto!, { modulo: 'registro', nivel: 'completo', alcance: 'todos' });
  await agregarMiembro(app, empresa, carla!, { modulo: 'registro', nivel: 'completo', alcance: 'todos' });
  await agregarMiembro(app, empresa, lector!, { modulo: 'registro', nivel: 'lectura', alcance: 'todos' });
  return { empresa, dueno: dueno!, beto: beto!, carla: carla!, lector: lector! };
}

export const proveedorDe = async (s: Sesion, nombre: string): Promise<string> => (await datosDe(s, 'clientes_crear', { nombre, tipo: 'proveedor' })).id;

/** Una deuda por pagar con vencimiento dentro de `dias`. */
export const deudaPorPagar = async (s: Sesion, proveedorId: string, totalCentimos: number, dias = 10): Promise<any> =>
  datosDe(s, 'deuda_crear', { tipo: 'por_pagar', contactoId: proveedorId, concepto: 'Resmas A4', totalCentimos, venceEn: diaMas(dias) });

/** Anota una cuenta con `creador` y la verifica `verificador`; devuelve el id de la cuenta verificada. */
export async function cuentaVerificada(creador: Sesion, verificador: Sesion, proveedorId: string, extra: Record<string, unknown> = {}): Promise<string> {
  const cuenta = { proveedorId, banco: 'bcp', tipoNumero: 'cuenta', numero: NUMERO_DE_CUENTA, titular: 'Papelera Lima SAC', ...extra };
  const hecha = (await confirmando(creador, 'cuenta_proveedor_guardar', cuenta)).respuesta;
  if (!hecha.cuerpo?.ok) throw new Error(`No se pudo anotar la cuenta: ${JSON.stringify(hecha.cuerpo)}`);
  const id = hecha.cuerpo.datos.id as string;
  const v = (await confirmando(verificador, 'cuenta_proveedor_verificar', { id })).respuesta;
  if (!v.cuerpo?.ok) throw new Error(`No se pudo verificar la cuenta: ${JSON.stringify(v.cuerpo)}`);
  return id;
}

/** Aprueba (acción crítica en dos pasos) y devuelve lo que respondió la herramienta. */
export async function aprobar(s: Sesion, ids: string[]): Promise<{ pagos: any[]; omitidos: any[] }> {
  const r = (await confirmando(s, 'pagos_aprobar', { ids })).respuesta;
  if (!r.cuerpo?.ok) throw new Error(`pagos_aprobar respondió ${r.estado}: ${JSON.stringify(r.cuerpo)}`);
  return r.cuerpo.datos;
}

export const programar = async (s: Sesion, args: Record<string, unknown>): Promise<any> => datosDe(s, 'pago_programar', args);

export type EventoCrudo = { entidad: string; accion: string; estado_anterior: string | null; estado_nuevo: string | null; usuario_id: string; motivo: string | null; datos: any };

/** Los eventos de pagos de una empresa (de un pago, si se indica) en el orden en que ocurrieron. */
export const eventosDePagos = (pool: Pool, empresaId: string, donde = 'true', params: unknown[] = []): Promise<EventoCrudo[]> =>
  comoEmpresa(pool, empresaId, async (c) => (await c.query(`select entidad, accion, estado_anterior, estado_nuevo, usuario_id, motivo, datos from registro.pago_eventos where ${donde} order by creado_en, id`, params)).rows as EventoCrudo[]);
