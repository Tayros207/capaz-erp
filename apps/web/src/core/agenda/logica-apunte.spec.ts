import { describe, expect, it } from 'vitest';
import type { ApunteDto } from '@capaz/shared';
import {
  agregarPaso, argumentosDeEdicion, cambiarPaso, cambioDeDia, formularioDesdeApunte, pasosLimpios, quitarPaso, resumenDePasos, rutaDeEnlace, textoDeEventoDeApunte, validarApunte,
} from './logica-apunte.ts';

const apunte: ApunteDto = {
  id: 'a1', titulo: 'Comprar cartulina', detalle: 'Mate, 300 g', dia: '2026-12-15', atrasado: false, responsableId: 'u2', responsableNombre: 'Rosa', etiqueta: 'compras',
  pasos: [{ texto: 'Pedir precio', hecho: true }, { texto: 'Pagar', hecho: false }], enlace: { tipo: 'pedido', id: 'p1' }, posicion: 1, visibilidad: 'empresa', hecho: false,
  hechoEn: null, hechoPor: null, creadoPor: 'u1', creadoPorNombre: 'Luis', creadoEn: '2026-12-15T10:00:00.000Z', actualizadoEn: '2026-12-15T10:00:00.000Z',
};

describe('formulario de apunte', () => {
  it('parte del apunte guardado y, sin tocar nada, no hay cambios', () => {
    const f = formularioDesdeApunte(apunte);
    expect(f).toMatchObject({ titulo: 'Comprar cartulina', dia: '2026-12-15', responsableId: 'u2' });
    expect(argumentosDeEdicion(apunte, f)).toBeNull();
    expect(cambioDeDia(apunte, f)).toBeUndefined();
  });
  it('manda solo lo que cambió y usa null para quitar', () => {
    const f = { ...formularioDesdeApunte(apunte), titulo: '  Comprar cartón ', detalle: '  ', responsableId: '', enlace: null };
    expect(argumentosDeEdicion(apunte, f)).toEqual({ id: 'a1', titulo: 'Comprar cartón', detalle: null, responsableId: null, enlace: null });
  });
  it('los pasos viajan completos solo si cambian y se ignoran los vacíos', () => {
    const f = formularioDesdeApunte(apunte);
    expect(argumentosDeEdicion(apunte, { ...f, pasos: [...f.pasos, { texto: '   ', hecho: false }] })).toBeNull();
    expect(argumentosDeEdicion(apunte, { ...f, pasos: cambiarPaso(f.pasos, 1, { hecho: true }) })).toEqual({ id: 'a1', pasos: [{ texto: 'Pedir precio', hecho: true }, { texto: 'Pagar', hecho: true }] });
  });
  it('el día cambia por separado: nuevo día, o null si se deja sin fecha', () => {
    expect(cambioDeDia(apunte, { dia: '2026-12-18' })).toBe('2026-12-18');
    expect(cambioDeDia(apunte, { dia: '' })).toBeNull();
    expect(cambioDeDia({ dia: null }, { dia: '' })).toBeUndefined();
  });
  it('valida título, largos, día y pasos', () => {
    const f = formularioDesdeApunte(apunte);
    expect(validarApunte(f)).toEqual({});
    expect(validarApunte({ ...f, titulo: ' ' }).titulo).toBe('Escribe qué hay que hacer.');
    expect(validarApunte({ ...f, titulo: 'x'.repeat(201) }).titulo).toContain('200');
    expect(validarApunte({ ...f, etiqueta: 'x'.repeat(31) }).etiqueta).toContain('30');
    expect(validarApunte({ ...f, dia: '2026-1' }).dia).toBeDefined();
    expect(validarApunte({ ...f, pasos: Array.from({ length: 21 }, () => ({ texto: 'a', hecho: false })) }).pasos).toContain('20');
  });
});

describe('pasos', () => {
  it('agrega hasta el máximo, quita y cambia', () => {
    expect(agregarPaso([])).toEqual([{ texto: '', hecho: false }]);
    expect(agregarPaso(Array.from({ length: 20 }, () => ({ texto: 'a', hecho: false })))).toHaveLength(20);
    expect(quitarPaso(apunte.pasos, 0)).toEqual([{ texto: 'Pagar', hecho: false }]);
    expect(pasosLimpios([{ texto: ' a ', hecho: true }, { texto: '', hecho: false }])).toEqual([{ texto: 'a', hecho: true }]);
  });
  it('resume cuántos van', () => {
    expect([resumenDePasos([]), resumenDePasos(apunte.pasos), resumenDePasos([{ texto: 'a', hecho: false }])]).toEqual(['', '1 de 2 pasos', '0 de 1 paso']);
  });
});

describe('enlace e historial', () => {
  it('lleva a la pantalla del pedido, cliente o deuda; el pago aún no tiene', () => {
    expect(rutaDeEnlace({ tipo: 'pedido', id: 'p 1' })).toBe('/m/ordenes/p%201');
    expect(rutaDeEnlace({ tipo: 'cliente', id: 'c1' })).toBe('/clientes/c1');
    expect(rutaDeEnlace({ tipo: 'deuda', id: 'd1' })).toBe('/m/registro/deudas/d1');
    expect(rutaDeEnlace({ tipo: 'pago', id: 'x' })).toBeNull();
  });
  it('cuenta lo que pasó con el apunte', () => {
    const e = (accion: Parameters<typeof textoDeEventoDeApunte>[0]['accion'], a: string | null = null, n: string | null = null) => textoDeEventoDeApunte({ accion, diaAnterior: a, diaNuevo: n });
    expect(e('creado', null, '2026-12-15')).toBe('Se anotó para el 15/12/2026');
    expect(e('creado')).toBe('Se anotó sin fecha');
    expect(e('movido', '2026-12-15', null)).toBe('Pasó de 15/12/2026 a sin fecha');
    expect([e('hecho'), e('reabierto'), e('archivado'), e('editado')]).toEqual(['Se marcó como hecho', 'Se volvió a abrir', 'Se archivó', 'Se cambió el apunte']);
  });
});
