import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sumarDias } from '@capaz/shared';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { datosDe } from '../../registro/herramientas/pruebas-de-registro.js';

// Máquinas del taller por HTTP real: cuándo toca, parada, historial, «Mi día» y lo que no debe pasar.

let app: AppDePruebas;
let dueno: Sesion;
let lector: Sesion;
let ajeno: Sesion;
let hoy: string;

const codigo = (r: { cuerpo: any }) => r.cuerpo?.error?.codigo;
const crear = (nombre: string, extra: Record<string, unknown> = {}) => datosDe(dueno, 'produccion_maquina_crear', { nombre, ...extra });
const confirmando = async (s: Sesion, nombre: string, args: unknown) => {
  const pide = await s.herramienta(nombre, args);
  const token = pide.cuerpo?.requiereConfirmacion?.token as string | undefined;
  return token ? s.herramienta(nombre, args, { confirmacion: token }) : pide;
};

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, lector, ajeno] = await Promise.all(['Dueña de máquinas', 'Lector de máquinas', 'Ajena de máquinas'].map((n) => abrirSesion(app, n)));
  const a = await crearEmpresa(dueno, 'Taller A de máquinas');
  await Promise.all([activarModulo(a, 'produccion'), activarModulo(await crearEmpresa(ajeno, 'Taller B de máquinas'), 'produccion')]);
  await agregarMiembro(app, a, lector, { modulo: 'produccion', nivel: 'lectura', alcance: 'todos' });
  hoy = (await datosDe(dueno, 'produccion_pendientes', {})).fecha;
});
afterAll(async () => {
  await app.cerrar();
});

describe('máquinas y mantenimiento', () => {
  it('calcula cuándo toca, y un preventivo vuelve a contar pero una reparación no', async () => {
    const m = await crear('Guillotina', { cadaDias: 90, desdeEl: sumarDias(hoy, -100) });
    expect(m).toMatchObject({ situacion: 'vencido', diasParaElProximo: -10 });
    const reparada = await datosDe(dueno, 'produccion_mantenimiento_anotar', { maquinaId: m.id, tipo: 'reparacion', queSeHizo: 'Fusible', costoCentimos: 500 });
    expect(reparada.maquina.situacion).toBe('vencido');
    const hecha = await datosDe(dueno, 'produccion_mantenimiento_anotar', { maquinaId: m.id, queSeHizo: 'Cuchilla y engrase' });
    expect(hecha.maquina).toMatchObject({ situacion: 'al_dia', ultimoPreventivo: hoy, proximo: sumarDias(hoy, 90) });
    expect(hecha.mantenimientos).toHaveLength(2);

    const anotada = hecha.mantenimientos.find((x: any) => x.tipo === 'preventivo');
    const anulada = (await confirmando(dueno, 'produccion_mantenimiento_anular', { id: anotada.id })).cuerpo.datos;
    expect(anulada.maquina.situacion).toBe('vencido');
    expect(anulada.mantenimientos.find((x: any) => x.id === anotada.id).anuladoEn).not.toBeNull();
  });

  it('una parada sale en «Mi día» hasta que se reactiva; archivada no aparece', async () => {
    const m = await crear('Plastificadora');
    expect(m).toMatchObject({ situacion: 'sin_plan', proximo: null });
    await datosDe(dueno, 'produccion_maquina_parar', { id: m.id, motivo: 'Falla el rodillo' });
    const tarjetas = async () => (await datosDe(dueno, 'produccion_pendientes', {})).tarjetas.filter((t: any) => t.entidad.id === m.id);
    expect((await tarjetas())[0]).toMatchObject({ grupo: 'mantenimiento', urgencia: 'atrasado' });
    expect((await datosDe(dueno, 'mi_dia_ver', {})).grupos.flatMap((g: any) => g.tarjetas).some((t: any) => t.entidad.id === m.id)).toBe(true);
    await datosDe(dueno, 'produccion_maquina_reactivar', { id: m.id });
    expect(await tarjetas()).toEqual([]);

    await datosDe(dueno, 'produccion_maquina_archivar', { id: m.id });
    const ids = async (incluirArchivadas: boolean) => (await datosDe(dueno, 'produccion_maquinas_listar', { incluirArchivadas })).items.map((x: any) => x.id);
    expect(await ids(false)).not.toContain(m.id);
    expect(await ids(true)).toContain(m.id);
    expect(codigo(await dueno.herramienta('produccion_mantenimiento_anotar', { maquinaId: m.id, queSeHizo: 'x' }))).toBe('no_encontrado');
  });

  it('no repite nombres ni acepta fechas futuras', async () => {
    const m = await crear('Láser CO2');
    expect(codigo(await dueno.herramienta('produccion_maquina_crear', { nombre: '  laser co2 ' }))).toBe('conflicto');
    expect(codigo(await dueno.herramienta('produccion_mantenimiento_anotar', { maquinaId: m.id, queSeHizo: 'x', fecha: sumarDias(hoy, 1) }))).toBe('argumentos_invalidos');
    expect(codigo(await dueno.herramienta('produccion_maquina_crear', { nombre: 'Otra', desdeEl: sumarDias(hoy, 1) }))).toBe('argumentos_invalidos');
    await datosDe(dueno, 'produccion_maquina_archivar', { id: m.id });
    await crear('Laser CO2');
    expect(codigo(await dueno.herramienta('produccion_maquina_restaurar', { id: m.id }))).toBe('conflicto');
  });

  it('quien solo lee no cambia nada y otra empresa no ve ni toca', async () => {
    const m = await crear('Plotter', { cadaDias: 30 });
    expect((await datosDe(lector, 'produccion_maquinas_listar', {})).items.map((x: any) => x.id)).toContain(m.id);
    expect(codigo(await lector.herramienta('produccion_maquina_parar', { id: m.id }))).toBe('modulo_solo_lectura');
    expect((await datosDe(ajeno, 'produccion_maquinas_listar', {})).items).toEqual([]);
    expect(codigo(await ajeno.herramienta('produccion_maquina_ver', { id: m.id }))).toBe('no_encontrado');
    expect(codigo(await ajeno.herramienta('produccion_maquina_editar', { id: m.id, cadaDias: 5 }))).toBe('no_encontrado');
    expect(codigo(await ajeno.herramienta('produccion_mantenimiento_anotar', { maquinaId: m.id, queSeHizo: 'x' }))).toBe('no_encontrado');
  });
});
