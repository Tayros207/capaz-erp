import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { levantarApp, type AppDePruebas } from '../../pruebas/app-de-pruebas.js';
import { RegistroDeHerramientas } from '../herramientas/registro.js';
import type { ContextoDeHerramienta } from '../herramientas/tipos.js';
import { CatalogoDeModulos } from '../modulos/catalogo.js';
import { mapaDelSoftware } from './atender-meta.js';
import { recortar } from './recorte.js';

// Contra el registro real: un módulo nuevo que guarda datos y no da ninguna lectura sería invisible para el asistente.

let app: AppDePruebas;
beforeAll(async () => { app = await levantarApp({ alta: 'abierta' }); });
afterAll(async () => { await app.cerrar(); });

/** Módulos sin lecturas en su propia área, cada uno con su motivo. */
const SIN_LECTURAS: Readonly<Record<string, string>> = { webhooks: 'sus herramientas están registradas en «core» (usan los permisos `conexiones:*`)' };

describe('el asistente ve cada módulo', () => {
  it('el mapa completo de quien tiene todo cabe en un resultado, sin recortes', () => {
    const todas = app.obtener(RegistroDeHerramientas).todas();
    const ctx = {
      rol: 'owner',
      permisos: [...new Set(todas.map((h) => h.permiso))],
      modulos: [...new Set(todas.map((h) => h.modulo))].map((codigo) => ({ codigo, puedeEntrar: true, puedeEscribir: true })),
    } as unknown as ContextoDeHerramienta;
    const nombres = Object.fromEntries(app.obtener(CatalogoDeModulos).contratables().map((m) => [m.codigo, { nombre: m.nombre, familia: m.familia, descripcion: m.descripcion }]));
    expect(recortar(mapaDelSoftware(todas, ctx, 'directa', {}, nombres))).not.toContain('_recortado');
  });

  it('todo módulo terminado tiene al menos una herramienta de lectura', () => {
    const conLectura = new Set(app.obtener(RegistroDeHerramientas).todas().filter((h) => h.criticidad === 'lectura').map((h) => h.modulo));
    const ciegos = app.obtener(CatalogoDeModulos).contratables().filter((m) => !m.enConstruccion && !(m.codigo in SIN_LECTURAS) && !conLectura.has(m.codigo)).map((m) => m.codigo);
    expect(ciegos).toEqual([]);
  });
});
