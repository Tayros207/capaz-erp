import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ContextoDeHerramienta } from '../herramientas/tipos.js';
import { mapaDelSoftware } from './atender-meta.js';
import { pantallasPara } from './pantallas-del-erp.js';
import { PANTALLAS_DEL_NUCLEO } from './pantallas-del-nucleo.js';
import type { NombresDeArea } from './tipos-del-turno.js';

// Que el asistente no se quede ciego ante lo que se agrega: las pantallas fijas del menú de la web y los módulos del manifiesto.

/** El menú se lee como texto: la API no importa a la web. */
const MENU = readFileSync(new URL('../../../../web/src/app/carcasa/menu.ts', import.meta.url), 'utf8');
/** Cada `fijo('clave', 'Nombre', '/ruta'` del menú. La consola del operador no es una pantalla de la empresa. */
const FIJAS = [...MENU.matchAll(/fijo\('[^']+', '([^']+)', '(\/[^']*)'/g)].map((m) => ({ nombre: m[1]!, ruta: m[2]! })).filter((p) => p.ruta !== '/plataforma');

describe('las pantallas que el asistente conoce', () => {
  it('toda pantalla fija del menú está en las del núcleo o en las del ERP', () => {
    const textos = pantallasPara(['registro', 'ordenes', 'crm', 'produccion'].map((codigo) => ({ codigo, puedeEscribir: true })));
    const delNucleo = new Set(PANTALLAS_DEL_NUCLEO.map((p) => p.ruta));
    const sinExplicar = FIJAS.filter((p) => !delNucleo.has(p.ruta) && !textos.some((t) => t.startsWith(p.nombre)));
    expect(FIJAS.length).toBeGreaterThanOrEqual(15);
    expect(sinExplicar).toEqual([]);
  });

  it('las del núcleo siguen existiendo en el menú', () => {
    const rutas = new Set(FIJAS.map((p) => p.ruta));
    expect(PANTALLAS_DEL_NUCLEO.filter((p) => !rutas.has(p.ruta))).toEqual([]);
  });
});

describe('software_mapa con lo que dicen los manifiestos', () => {
  const nombres: NombresDeArea = { nuevo: { nombre: 'Módulo nuevo', familia: 'ventas', descripcion: 'Algo recién agregado.', pantallas: ['Lista'] } };
  const ctx = (puedeEntrar: boolean) => ({ modulos: [{ codigo: 'nuevo', puedeEntrar, puedeEscribir: true }], permisos: [] }) as unknown as ContextoDeHerramienta;

  it('un módulo que aún no tiene herramientas igual se ve, con su descripción y sus pantallas', () => {
    expect(mapaDelSoftware([], ctx(true), 'directa', {}, nombres)).toMatchObject({ datos: { areas: [{ modulo: 'nuevo', nombre: 'Módulo nuevo', descripcion: 'Algo recién agregado.', herramientas: [] }] } });
    expect(mapaDelSoftware([], ctx(true), 'directa', { modulo: 'Módulo nuevo' }, nombres)).toMatchObject({ datos: { modulo: 'nuevo', pantallas: ['Lista'] } });
  });

  it('«Pagos» de Personal solo se le nombra a quien administra', () => {
    const personal: NombresDeArea = { personal: { nombre: 'Personal', familia: 'personal', pantallas: ['Asistencia', 'Pagos'] } };
    const como = (rol: string) => ({ rol, modulos: [{ codigo: 'personal', puedeEntrar: true, puedeEscribir: true }], permisos: ['personal:pagos'] }) as unknown as ContextoDeHerramienta;
    const pantallas = (rol: string) => mapaDelSoftware([], como(rol), 'directa', { modulo: 'personal' }, personal);
    expect(pantallas('member')).toMatchObject({ datos: { pantallas: ['Asistencia'] } });
    expect(pantallas('admin')).toMatchObject({ datos: { pantallas: ['Asistencia', 'Pagos'] } });
  });

  it('el que la persona no puede abrir no se ve', () => {
    expect(mapaDelSoftware([], ctx(false), 'directa', {}, nombres)).toMatchObject({ datos: { areas: [] } });
    expect(mapaDelSoftware([], ctx(false), 'directa', { modulo: 'nuevo' }, nombres).ok).toBe(false);
  });
});
