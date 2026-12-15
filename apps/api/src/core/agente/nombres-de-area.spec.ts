import type { AccesoDeModulo } from '@capaz/shared';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { ContextoDeHerramienta, HerramientaRegistrada } from '../herramientas/tipos.js';
import { mapaDelSoftware } from './atender-meta.js';
import { etiquetaDeArea, normalizarNombre, resolverArea } from './nombres-de-area.js';
import type { NombresDeArea } from './tipos-del-turno.js';

const NOMBRES: NombresDeArea = {
  registro: { nombre: 'Dinero', familia: 'finanzas' },
  ordenes: { nombre: 'Pedidos', familia: 'ventas' },
  crm: { nombre: 'CRM', familia: 'ventas' },
  produccion: { nombre: 'Producción', familia: 'produccion' },
};
const CODIGOS = ['crm', 'ordenes', 'produccion', 'registro'];

describe('resolverArea', () => {
  it('el código exacto manda', () => {
    expect(resolverArea('registro', CODIGOS, NOMBRES)).toEqual({ codigo: 'registro' });
  });

  it('«dinero» y «Dinero» llegan a «registro»: el nombre del menú, sin importar mayúsculas', () => {
    expect(resolverArea('dinero', CODIGOS, NOMBRES)).toEqual({ codigo: 'registro' });
    expect(resolverArea('  Dinero ', CODIGOS, NOMBRES)).toEqual({ codigo: 'registro' });
    expect(resolverArea('Pedidos', CODIGOS, NOMBRES)).toEqual({ codigo: 'ordenes' });
  });

  it('el nombre del menú («finanzas») llega a su única área; una familia con varias no elige por la persona', () => {
    expect(resolverArea('Finanzas', CODIGOS, NOMBRES)).toEqual({ codigo: 'registro' });
    expect(resolverArea('ventas', CODIGOS, NOMBRES)).toEqual({ varias: ['crm', 'ordenes'] });
  });

  it('sin tildes: «produccion» y «Producción» son lo mismo', () => {
    expect(resolverArea('Producción', CODIGOS, NOMBRES)).toEqual({ codigo: 'produccion' });
    expect(normalizarNombre('Producción')).toBe('produccion');
  });

  it('solo mira las áreas disponibles: lo que la persona no puede usar no se confirma', () => {
    expect(resolverArea('dinero', ['ordenes'], NOMBRES)).toBeNull();
    expect(resolverArea('finanzas', ['ordenes'], NOMBRES)).toBeNull();
  });

  it('sin nombres, solo vale el código; un texto vacío o desconocido no resuelve nada', () => {
    expect(resolverArea('dinero', CODIGOS, undefined)).toBeNull();
    expect(resolverArea('!!!', CODIGOS, NOMBRES)).toBeNull();
    expect(resolverArea('inventado', CODIGOS, NOMBRES)).toBeNull();
  });
});

describe('etiquetaDeArea', () => {
  it('muestra el nombre solo si es otro que el código', () => {
    expect(etiquetaDeArea('registro', NOMBRES)).toBe('Dinero («registro»)');
    expect(etiquetaDeArea('crm', NOMBRES)).toBe('«crm»');
    expect(etiquetaDeArea('produccion', NOMBRES)).toBe('«produccion»');
    expect(etiquetaDeArea('registro', undefined)).toBe('«registro»');
  });
});

describe('software_mapa con nombres de área', () => {
  const acceso = (codigo: string): AccesoDeModulo => ({ codigo, motivo: 'activo', visible: true, puedeEntrar: true, puedeEscribir: true, nivel: 'completo', alcance: 'todos', diasDePrueba: null });
  const ctx: ContextoDeHerramienta = { requestId: 'r', empresaId: 'e', usuarioId: 'u', rol: 'member', permisos: [], modulos: [acceso('core'), acceso('registro'), acceso('ordenes')], canal: 'agente' };
  const herr = (nombre: string, modulo: string): HerramientaRegistrada => ({
    nombre, modulo, permiso: null, criticidad: 'lectura', idempotente: false, mueveDinero: false,
    ayuda: { titulo: nombre, paraQueSirve: `Sirve para ${nombre}`, cuandoUsarla: '', campos: [], ejemploTecleado: '', ejemploHablado: '', erroresComunes: ['x'], relacionadas: [] },
    entrada: z.strictObject({}), salida: z.unknown(), resumir: null, auditar: null, ejecutar: async () => ({ ok: true, datos: {}, avisos: [] }),
  });
  const registro = [herr('deudas_listar', 'registro'), herr('pedidos_listar', 'ordenes')];
  const mapa = (modulo: string | undefined) => mapaDelSoftware(registro, ctx, 'directa', modulo === undefined ? {} : { modulo }, NOMBRES);

  it('pedir «dinero» da las herramientas de «registro», que es lo que la persona quería', () => {
    const r = mapa('dinero');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.datos).toMatchObject({ modulo: 'registro', nombre: 'Dinero', herramientas: [{ nombre: 'deudas_listar' }] });
  });

  it('sin área, cada una trae su nombre para que el asistente sepa que «Dinero» es «registro»', () => {
    const r = mapa(undefined);
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.datos as { areas: unknown[] }).areas).toEqual([
      { modulo: 'ordenes', nombre: 'Pedidos', herramientas: ['pedidos_listar'] },
      { modulo: 'registro', nombre: 'Dinero', herramientas: ['deudas_listar'] },
    ]);
  });

  it('un área que no existe lista las disponibles con nombre y código, para corregir sin adivinar', () => {
    const r = mapa('almacen');
    expect(r.ok).toBe(false);
    if (!r.ok && 'error' in r) expect(r.error.mensaje).toContain('Pedidos («ordenes»), Dinero («registro»)');
  });

  it('una familia con varias áreas pide elegir una, sin escoger por la persona', () => {
    const r = mapaDelSoftware([...registro, herr('actividades_listar', 'crm')], { ...ctx, modulos: [...ctx.modulos, acceso('crm')] }, 'directa', { modulo: 'ventas' }, NOMBRES);
    expect(r.ok).toBe(false);
  });
});
