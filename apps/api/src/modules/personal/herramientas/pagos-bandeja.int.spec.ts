import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import type { NombreDeHerramienta } from '@capaz/shared';
import { abrirPool, conEmpresaDePruebas } from '../../../pruebas/base-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type RespuestaHttp, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { proponerBorrador } from '../../../core/borradores/proponer.js';
import { codigo, crearColaborador, datos, hoyDe } from './pruebas-de-personal.js';

// La bandeja de borradores no puede enseñar sueldos: una propuesta de pagos lleva en sus argumentos cuánto gana alguien.
// Quien no puede usar la herramienta propuesta no ve el borrador (lista, detalle, resumen, métricas, «Mi día») ni lo
// resuelve; las de pagos, además, solo el dueño y los administradores.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion;
let admin: Sesion;
let miembro: Sesion; // member: personal completo, todos (tiene `personal:pagos`, pero no administra)
let lector: Sesion; // member: personal en lectura
let empresaA: string;
let rosa: { id: string };
let hoy: string;
let bAcuerdo: string;
let bPago: string;
let bAdelanto: string;

// Un sueldo que no se parece a nada más: si aparece en una respuesta, se fugó.
const SUELDO = 987_654;
const SECRETOS = [String(SUELDO), '9,876.54', 'Rosa Mamani'];
const h = (s: Sesion, nombre: string, args: Record<string, unknown> = {}) => s.herramienta(nombre, args);
const sinSecretos = (r: RespuestaHttp, donde: string) => {
  for (const secreto of SECRETOS) expect(JSON.stringify(r.cuerpo), `${donde}: ${secreto}`).not.toContain(secreto);
};
const idsDe = async (s: Sesion): Promise<string[]> => datos(await h(s, 'borradores_listar', { estado: 'pendiente' })).items.map((b: any) => b.id);

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, admin, miembro, lector] = await Promise.all(['Dueña', 'Administradora', 'Miembro', 'Lectora'].map((n) => abrirSesion(app, n)));
  empresaA = await crearEmpresa(dueno, 'Empresa A de la bandeja de pagos');
  await activarModulo(empresaA, 'personal');
  await agregarMiembro(app, empresaA, admin, { modulo: 'personal', nivel: 'completo', alcance: 'todos' });
  await agregarMiembro(app, empresaA, miembro, { modulo: 'personal', nivel: 'completo', alcance: 'todos' });
  await agregarMiembro(app, empresaA, lector, { modulo: 'personal', nivel: 'lectura', alcance: 'todos' });
  const auth = abrirPool('auth');
  await auth.query(`update auth.member set role = 'admin' where organization_id = $1 and user_id = $2`, [empresaA, admin.usuarioId]);
  await auth.end();
  rosa = await crearColaborador(dueno, 'Rosa Mamani');
  hoy = await hoyDe(dueno);
  const proponer = async (herramienta: string, args: unknown, resumen: string): Promise<string> =>
    (await conEmpresaDePruebas(appPool)({ empresaId: empresaA, usuarioId: dueno.usuarioId }, (tx) => proponerBorrador(tx, { herramienta: herramienta as NombreDeHerramienta, args, resumen, origen: 'voz', propuestoPor: dueno.usuarioId }))).id;
  bAcuerdo = await proponer('acuerdo_pago_fijar', { colaboradorId: rosa.id, periodo: 'semanal', montoCentimos: SUELDO }, 'Rosa Mamani gana S/ 9,876.54 cada semana');
  bPago = await proponer('pago_personal_preparar', { colaboradorId: rosa.id, desde: hoy, hasta: hoy, baseCentimos: SUELDO, conceptos: [] }, 'Pago a Rosa Mamani: S/ 9,876.54');
  bAdelanto = await proponer('adelanto_registrar', { colaboradorId: rosa.id, montoCentimos: 12_300 }, 'Adelanto de S/ 123.00');
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('quien no puede usar la herramienta no ve la propuesta', () => {
  it('un member en lectura no ve ninguna: ni lista, ni detalle, ni resumen, ni métricas, ni «Mi día»', async () => {
    const lista = await h(lector, 'borradores_listar', {});
    expect(datos(lista).items).toEqual([]);
    sinSecretos(lista, 'lista');
    for (const id of [bAcuerdo, bPago, bAdelanto]) {
      const r = await h(lector, 'borrador_ver', { id });
      expect(codigo(r), id).toBe('no_encontrado');
      sinSecretos(r, 'detalle');
    }
    expect(datos(await h(lector, 'borradores_resumen'))).toEqual({ pendientes: 0, deAltaPrioridad: 0 });
    expect(datos(await h(lector, 'borradores_metricas', { desde: hoy, hasta: hoy }))).toMatchObject({ propuestos: 0, pendientes: 0 });
    const miDia = await h(lector, 'mi_dia_ver');
    expect(datos(miDia).resumen.porAprobar).toBe(0);
    sinSecretos(miDia, 'Mi día');
    for (const [nombre, args] of [['borrador_aprobar', { id: bPago }], ['borrador_corregir', { id: bPago, args: { baseCentimos: 1 } }], ['borrador_descartar', { id: bPago, motivo: 'x' }]] as const) {
      const r = await h(lector, nombre, args);
      expect(codigo(r), nombre).toBe('modulo_solo_lectura');
      sinSecretos(r, nombre);
    }
  });

  it('un member con acceso completo que no administra ve la de adelantos, pero ninguna de pagos, y no las resuelve', async () => {
    const lista = await h(miembro, 'borradores_listar', {});
    expect(datos(lista).items.map((b: any) => b.id)).toEqual([bAdelanto]);
    sinSecretos(lista, 'lista');
    for (const id of [bAcuerdo, bPago]) {
      const r = await h(miembro, 'borrador_ver', { id });
      expect(codigo(r), id).toBe('no_encontrado');
      sinSecretos(r, 'detalle');
    }
    expect(datos(await h(miembro, 'borrador_ver', { id: bAdelanto }))).toMatchObject({ id: bAdelanto, herramienta: 'adelanto_registrar' });
    expect(datos(await h(miembro, 'borradores_resumen'))).toEqual({ pendientes: 1, deAltaPrioridad: 0 });
    expect(datos(await h(miembro, 'borradores_metricas', { desde: hoy, hasta: hoy }))).toMatchObject({ propuestos: 1, pendientes: 1 });
    const miDia = await h(miembro, 'mi_dia_ver');
    expect(datos(miDia).resumen.porAprobar).toBe(1);
    sinSecretos(miDia, 'Mi día');
    for (const id of [bAcuerdo, bPago]) {
      for (const [nombre, args] of [['borrador_aprobar', { id }], ['borrador_corregir', { id, args: { colaboradorId: rosa.id, montoCentimos: 1 } }], ['borrador_descartar', { id, motivo: 'no va' }]] as const) {
        const r = await h(miembro, nombre, args);
        expect(codigo(r), nombre).toBe('sin_permiso');
        sinSecretos(r, nombre);
      }
    }
    // Nada cambió: siguen por aprobar, con sus datos intactos, y no se fijó ningún sueldo.
    expect(datos(await h(dueno, 'borrador_ver', { id: bPago }))).toMatchObject({ estado: 'pendiente', args: { baseCentimos: SUELDO } });
    expect(datos(await h(dueno, 'borrador_ver', { id: bAcuerdo }))).toMatchObject({ estado: 'pendiente', args: { montoCentimos: SUELDO } });
    expect(datos(await h(dueno, 'acuerdo_pago_ver', { colaboradorId: rosa.id })).vigente).toBeNull();
  });
});

describe('el dueño y los administradores', () => {
  it('ven las tres, con sus datos, en la lista, el resumen, las métricas y «Mi día»', async () => {
    for (const s of [dueno, admin]) {
      expect((await idsDe(s)).sort()).toEqual([bAcuerdo, bPago, bAdelanto].sort());
      expect(datos(await h(s, 'borradores_resumen')).pendientes).toBe(3);
      expect(datos(await h(s, 'borradores_metricas', { desde: hoy, hasta: hoy }))).toMatchObject({ propuestos: 3, pendientes: 3 });
      expect(datos(await h(s, 'borrador_ver', { id: bAcuerdo }))).toMatchObject({ herramienta: 'acuerdo_pago_fijar', args: { montoCentimos: SUELDO } });
      expect(datos(await h(s, 'mi_dia_ver')).resumen.porAprobar).toBe(3);
    }
  });

  it('una administradora descarta una y la dueña aprueba otra: la propuesta se ejecuta', async () => {
    expect(datos(await h(admin, 'borrador_descartar', { id: bPago, motivo: 'Todavía no' }))).toMatchObject({ id: bPago, estado: 'descartado' });
    let r = await h(dueno, 'borrador_aprobar', { id: bAcuerdo });
    const token = r.cuerpo?.requiereConfirmacion?.token;
    if (token) r = await h(dueno, 'borrador_aprobar', { id: bAcuerdo, confirmacion: token });
    expect(datos(r).borrador ?? datos(r)).toMatchObject({ id: bAcuerdo });
    expect(datos(await h(dueno, 'acuerdo_pago_ver', { colaboradorId: rosa.id })).vigente).toMatchObject({ periodo: 'semanal', montoCentimos: SUELDO });
    expect(await idsDe(dueno)).toEqual([bAdelanto]);
    expect(await idsDe(miembro)).toEqual([bAdelanto]);
  });
});
