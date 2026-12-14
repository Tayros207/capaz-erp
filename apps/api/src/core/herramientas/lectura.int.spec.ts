import { esDeLectura } from '@capaz/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { levantarApp, type AppDePruebas } from '../../pruebas/app-de-pruebas.js';
import { RegistroDeHerramientas } from './registro.js';

// La web decide con `esDeLectura` si dice «Guardado»: aquí se comprueba contra las herramientas que de verdad existen.
let app: AppDePruebas;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
});
afterAll(async () => {
  await app.cerrar();
});

describe('qué herramientas solo consultan', () => {
  it('la lista compartida coincide con la criticidad de cada herramienta registrada', () => {
    // Las escrituras de la consola de plataforma se registran como «lectura»; para la web sí cuentan como guardar.
    const todas = app.obtener(RegistroDeHerramientas).todas().filter((h) => !h.nombre.startsWith('plataforma_') || esDeLectura(h.nombre));
    const distintas = todas.filter((h) => esDeLectura(h.nombre) !== (h.criticidad === 'lectura')).map((h) => `${h.nombre} (${h.criticidad})`);
    expect(distintas).toEqual([]);
  });
});
