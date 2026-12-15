import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { codigo, confirmarCritica, crearBorrador, crearCliente, datos, eventosDe, mensaje } from './pruebas-de-pedidos.js';

// Etapas de producción (0052) por HTTP real: las de partida, el pedido sin etapa, mover dentro de un estado y entre estados
// (mismas reglas y mismo camino que `pedido_cambiar_estado`), archivar, permisos y aislamiento entre dos empresas.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion; // owner de A
let editor: Sesion; // member de A: pedidos completo
let lector: Sesion; // member de A: pedidos solo lectura
let ajeno: Sesion; // owner de B
let empresaA: string;
let empresaB: string;
let cliente: string;
let clienteB: string;

const etapas = async (s: Sesion = dueno, args: Record<string, unknown> = {}): Promise<any[]> => datos(await s.herramienta('pedido_etapas_listar', args)).items;
const etapaId = async (nombre: string, s: Sesion = dueno): Promise<string> => (await etapas(s, { incluirArchivadas: true })).find((e) => e.nombre === nombre && e.activa)!.id;
const ver = async (id: string, s: Sesion = dueno) => datos(await s.herramienta('pedido_ver', { id }));
const mover = (s: Sesion, id: string, etapa: string) => s.herramienta('pedido_cambiar_etapa', { id, etapaId: etapa });
const pasar = (id: string, estado: string, s: Sesion = dueno) => s.herramienta('pedido_cambiar_estado', { id, estado });

/** Un pedido confirmado (y, si se pide, llevado a otro estado por el camino de siempre). */
async function pedido(estado: 'confirmado' | 'en_proceso' | 'listo' | 'entregado' = 'confirmado', s = dueno, cli = cliente): Promise<any> {
  const b = await crearBorrador(s, cli);
  const c = datos(await s.herramienta('pedido_confirmar', { id: b.id }));
  return estado === 'confirmado' ? c : datos(await pasar(c.id, estado, s));
}
const tipos = (p: any): string[] => p.historial.map((e: any) => e.tipo);

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, editor, lector, ajeno] = await Promise.all(['Dueña', 'Editor', 'Lectora', 'Ajena'].map((n) => abrirSesion(app, n)));
  empresaA = await crearEmpresa(dueno, 'Empresa A de etapas');
  empresaB = await crearEmpresa(ajeno, 'Empresa B de etapas');
  await Promise.all([activarModulo(empresaA, 'ordenes'), activarModulo(empresaB, 'ordenes')]);
  await agregarMiembro(app, empresaA, editor, { modulo: 'ordenes', nivel: 'completo', alcance: 'todos' });
  await agregarMiembro(app, empresaA, lector, { modulo: 'ordenes', nivel: 'lectura', alcance: 'todos' });
  cliente = await crearCliente(dueno, 'Imprenta Sol');
  clienteB = await crearCliente(ajeno, 'Gráfica Luna');
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('las etapas de partida', () => {
  it('la primera vez que se piden se crean (aunque las pida quien solo lee) y no se duplican', async () => {
    const primera = await etapas(lector);
    expect(primera.map((e) => [e.estado, e.nombre, e.posicion])).toEqual([
      ['confirmado', 'Por empezar', 0],
      ['en_proceso', 'Diseño', 0],
      ['en_proceso', 'Prueba de color', 1],
      ['en_proceso', 'Impresión', 2],
      ['en_proceso', 'Acabado', 3],
      ['listo', 'Listo para entregar', 0],
      ['entregado', 'Entregado', 0],
    ]);
    const [segunda, tercera] = await Promise.all([etapas(dueno), etapas(editor)]);
    expect(segunda.map((e) => e.id)).toEqual(primera.map((e) => e.id));
    expect(tercera.map((e) => e.id)).toEqual(primera.map((e) => e.id));
  });

  it('cada empresa tiene las suyas: otra empresa no ve ni comparte las de A', async () => {
    const deB = await etapas(ajeno);
    expect(deB).toHaveLength(7);
    const deA = await etapas(dueno);
    expect(deB.some((e) => deA.some((a) => a.id === e.id))).toBe(false);
  });
});

describe('un pedido sin etapa', () => {
  it('aparece en la primera etapa de su estado y sigue ahí si cambia de estado por pedido_cambiar_estado', async () => {
    const p = await pedido('confirmado');
    expect(p).toMatchObject({ estado: 'confirmado', etapaNombre: 'Por empezar', etapaId: await etapaId('Por empezar') });
    const enProceso = datos(await pasar(p.id, 'en_proceso'));
    expect(enProceso).toMatchObject({ etapaNombre: 'Diseño', etapaId: await etapaId('Diseño') });
    const lista = datos(await dueno.herramienta('pedidos_listar', { estado: 'abiertos' })).items.find((x: any) => x.id === p.id);
    expect(lista).toMatchObject({ etapaNombre: 'Diseño', etapaId: await etapaId('Diseño') });
  });

  it('un borrador no tiene etapa y no se puede mover', async () => {
    const b = await crearBorrador(dueno, cliente);
    expect(b.etapaId ?? null).toBeNull();
    const r = await mover(dueno, b.id, await etapaId('Diseño'));
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/confírmalo primero/);
  });
});

describe('mover dentro de un estado', () => {
  it('solo cambia la etapa: un evento «etapa», ninguno de estado, y repetir el movimiento no suma nada', async () => {
    const p = await pedido('en_proceso');
    const antes = await ver(p.id);
    const r = datos(await mover(dueno, p.id, await etapaId('Impresión')));
    expect(r).toMatchObject({ estado: 'en_proceso', etapaNombre: 'Impresión' });
    expect(tipos(r).length).toBe(tipos(antes).length + 1);
    expect(r.historial[0]).toMatchObject({ tipo: 'etapa', nota: '«Diseño» → «Impresión»', estadoAnterior: null, estadoNuevo: null });
    const otra = datos(await mover(dueno, p.id, await etapaId('Impresión')));
    expect(tipos(otra)).toEqual(tipos(r));
    expect((await ver(p.id)).actualizadoEn).toBe(r.actualizadoEn);
  });

  it('sin permiso de editar pedidos no se mueve nada, y no cambia ni la etapa ni el historial', async () => {
    const p = await pedido('en_proceso');
    const r = await mover(lector, p.id, await etapaId('Acabado'));
    expect(r.cuerpo.ok).toBe(false);
    expect(['sin_permiso', 'modulo_solo_lectura']).toContain(codigo(r));
    const despues = await ver(p.id);
    expect(despues).toMatchObject({ etapaNombre: 'Diseño' });
    expect(tipos(despues)).toEqual(tipos(p));
  });

  it('quien edita pedidos (editor) sí lo mueve', async () => {
    const p = await pedido('en_proceso');
    expect(datos(await mover(editor, p.id, await etapaId('Acabado')))).toMatchObject({ etapaNombre: 'Acabado' });
  });
});

describe('mover entre estados: mismas reglas y mismo camino que pedido_cambiar_estado', () => {
  it('de impresión a «Listo para entregar»: el pedido queda en listo, en esa etapa, con el evento de estado y el de etapa', async () => {
    const p = await pedido('en_proceso');
    await mover(dueno, p.id, await etapaId('Impresión'));
    const r = datos(await mover(dueno, p.id, await etapaId('Listo para entregar')));
    expect(r).toMatchObject({ estado: 'listo', etapaNombre: 'Listo para entregar' });
    expect(r.historial.slice(0, 2).map((e: any) => [e.tipo, e.estadoAnterior, e.estadoNuevo, e.nota])).toEqual([
      ['etapa', null, null, '«Impresión» → «Listo para entregar»'],
      ['estado', 'en_proceso', 'listo', null],
    ]);
  });

  it('retroceder un paso se permite y llega a la etapa pedida; saltarse reglas, no', async () => {
    const p = await pedido('listo');
    const atras = datos(await mover(dueno, p.id, await etapaId('Impresión')));
    expect(atras).toMatchObject({ estado: 'en_proceso', etapaNombre: 'Impresión' });
    const aListo = datos(await mover(dueno, p.id, await etapaId('Listo para entregar')));
    const aConfirmado = await mover(dueno, aListo.id, await etapaId('Por empezar'));
    expect(codigo(aConfirmado)).toBe('conflicto');
    expect(mensaje(aConfirmado)).toBe('Un pedido «listo» no puede pasar a «confirmado».');
    expect(await ver(p.id)).toMatchObject({ estado: 'listo', etapaNombre: 'Listo para entregar' });
  });

  it('a «Entregado» entrega el pedido con las mismas consecuencias (fecha, evento pedido.entregado) y ya no se mueve', async () => {
    const p = await pedido('listo');
    const r = datos(await mover(dueno, p.id, await etapaId('Entregado')));
    expect(r).toMatchObject({ estado: 'entregado', etapaNombre: 'Entregado' });
    expect(r.entregadoEn).not.toBeNull();
    expect(r.historial.slice(0, 2).map((e: any) => e.tipo)).toEqual(['etapa', 'estado']);
    expect((await eventosDe(appPool, empresaA, 'pedido.entregado')).filter((e) => e.carga.id === p.id)).toHaveLength(1);
    const otra = await mover(dueno, p.id, await etapaId('Diseño'));
    expect(codigo(otra)).toBe('conflicto');
    expect(await ver(p.id)).toMatchObject({ estado: 'entregado' });
  });

  it('un pedido cancelado no se mueve', async () => {
    const p = await pedido('confirmado');
    datos(await confirmarCritica(dueno, 'pedido_cancelar', { id: p.id, motivo: 'prueba' }));
    expect(codigo(await mover(dueno, p.id, await etapaId('Diseño')))).toBe('conflicto');
  });

  it('después de cambiar el estado por pedido_cambiar_estado la etapa vuelve a ser la primera de su estado', async () => {
    const p = await pedido('en_proceso');
    await mover(dueno, p.id, await etapaId('Acabado'));
    expect(datos(await pasar(p.id, 'listo'))).toMatchObject({ etapaNombre: 'Listo para entregar' });
    expect(datos(await pasar(p.id, 'en_proceso'))).toMatchObject({ etapaNombre: 'Diseño' });
  });

  it('dos personas mueven la misma tarjeta a la vez: gana el último y el pedido queda coherente', async () => {
    const p = await pedido('en_proceso');
    const [pruebaDeColor, acabado] = [await etapaId('Prueba de color'), await etapaId('Acabado')];
    const r = await Promise.all([mover(dueno, p.id, pruebaDeColor), mover(editor, p.id, acabado)]);
    expect(r.every((x) => x.cuerpo.ok)).toBe(true);
    const final = await ver(p.id);
    expect(['Prueba de color', 'Acabado']).toContain(final.etapaNombre);
    expect(final.historial.filter((e: any) => e.tipo === 'etapa')).toHaveLength(2);
  });
});

describe('configurar las etapas', () => {
  it('crear una etapa nueva (al final de su estado, o en el lugar pedido) y renombrarla', async () => {
    const nueva = datos(await dueno.herramienta('pedido_etapa_guardar', { nombre: ' Troquelado ', estado: 'en_proceso' }));
    expect(nueva).toMatchObject({ nombre: 'Troquelado', estado: 'en_proceso', posicion: 4, activa: true });
    const alPrincipio = datos(await dueno.herramienta('pedido_etapa_guardar', { nombre: 'Recepción de arte', estado: 'en_proceso', posicion: 0 }));
    expect(alPrincipio.posicion).toBe(0);
    const orden = (await etapas()).filter((e) => e.estado === 'en_proceso').map((e) => e.nombre);
    expect(orden).toEqual(['Recepción de arte', 'Diseño', 'Prueba de color', 'Impresión', 'Acabado', 'Troquelado']);
    const renombrada = datos(await dueno.herramienta('pedido_etapa_guardar', { id: nueva.id, nombre: 'Troquel y corte' }));
    expect(renombrada.nombre).toBe('Troquel y corte');
    const subida = datos(await dueno.herramienta('pedido_etapa_guardar', { id: nueva.id, posicion: 1 }));
    expect(subida.posicion).toBe(1);
    expect((await etapas()).filter((e) => e.estado === 'en_proceso').map((e) => e.nombre)).toEqual(['Recepción de arte', 'Troquel y corte', 'Diseño', 'Prueba de color', 'Impresión', 'Acabado']);
  });

  it('el nombre no se repite entre las activas (sin importar mayúsculas ni tildes) y el estado de una etapa no se cambia', async () => {
    const choque = await dueno.herramienta('pedido_etapa_guardar', { nombre: 'IMPRESION', estado: 'listo' });
    expect(codigo(choque)).toBe('conflicto');
    expect(mensaje(choque)).toBe('Ya existe una etapa llamada «Impresión».');
    const id = await etapaId('Diseño');
    expect(codigo(await dueno.herramienta('pedido_etapa_guardar', { id, nombre: 'Diseño', estado: 'listo' }))).toBe('conflicto');
    expect(codigo(await dueno.herramienta('pedido_etapa_guardar', { id, nombre: 'Acabado' }))).toBe('conflicto');
  });

  it('exige lo mínimo y rechaza lo que no es de un estado del tablero', async () => {
    for (const args of [{ nombre: 'Sin estado' }, { estado: 'listo' }, { nombre: 'Borrador', estado: 'borrador' }, { nombre: '   ', estado: 'listo' }, { nombre: 'x'.repeat(61), estado: 'listo' }, { id: await etapaId('Diseño') }]) {
      expect(codigo(await dueno.herramienta('pedido_etapa_guardar', args)), JSON.stringify(args)).toBe('argumentos_invalidos');
    }
  });

  it('configurar pide ordenes:configurar: quien solo lee no puede, quien tiene acceso completo sí', async () => {
    const r = await lector.herramienta('pedido_etapa_guardar', { nombre: 'Intento', estado: 'listo' });
    expect(r.cuerpo.ok).toBe(false);
    expect((await etapas()).some((e) => e.nombre === 'Intento')).toBe(false);
    expect((await lector.herramienta('pedido_etapa_archivar', { id: await etapaId('Acabado') })).cuerpo.ok).toBe(false);
    expect(datos(await editor.herramienta('pedido_etapa_guardar', { nombre: 'Etiquetado', estado: 'listo' }))).toMatchObject({ estado: 'listo' });
  });

  it('archivar una etapa pasa sus pedidos abiertos a la primera que queda, con su evento, y la saca del tablero', async () => {
    const pedidoEnPrueba = await pedido('en_proceso');
    await mover(dueno, pedidoEnPrueba.id, await etapaId('Prueba de color'));
    const sinEtapa = await pedido('en_proceso'); // está en Diseño por ser la primera
    const archivada = datos(await dueno.herramienta('pedido_etapa_archivar', { id: await etapaId('Recepción de arte') }));
    expect(archivada).toMatchObject({ etapa: { nombre: 'Recepción de arte', activa: false }, destino: { nombre: 'Troquel y corte' } });
    // «Recepción de arte» era la primera: el pedido sin etapa que no tenía ninguna pasa a la nueva primera, sin contar de más
    expect(await ver(sinEtapa.id)).toMatchObject({ etapaNombre: 'Troquel y corte' });
    expect(archivada.pedidosMovidos).toBeGreaterThanOrEqual(1);

    const ant = datos(await dueno.herramienta('pedido_etapa_archivar', { id: await etapaId('Prueba de color') }));
    expect(ant.pedidosMovidos).toBeGreaterThanOrEqual(1);
    const movido = await ver(pedidoEnPrueba.id);
    expect(movido.etapaNombre).toBe(ant.destino.nombre);
    expect(movido.historial[0]).toMatchObject({ tipo: 'etapa', nota: `«Prueba de color» → «${ant.destino.nombre}»` });
    expect((await etapas()).some((e) => e.nombre === 'Prueba de color')).toBe(false);
    expect((await etapas(dueno, { incluirArchivadas: true })).find((e) => e.nombre === 'Prueba de color')).toMatchObject({ activa: false });
    // Las posiciones de las que quedan siguen seguidas desde 0.
    const quedan = (await etapas()).filter((e) => e.estado === 'en_proceso');
    expect(quedan.map((e) => e.posicion)).toEqual(quedan.map((_, i) => i));
  });

  it('una etapa archivada no recibe pedidos, ni se archiva otra vez, y su nombre queda libre', async () => {
    const archivada = (await etapas(dueno, { incluirArchivadas: true })).find((e) => !e.activa)!;
    const p = await pedido('en_proceso');
    const r = await mover(dueno, p.id, archivada.id);
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/archivada/);
    expect(codigo(await dueno.herramienta('pedido_etapa_archivar', { id: archivada.id }))).toBe('conflicto');
    expect(datos(await dueno.herramienta('pedido_etapa_guardar', { nombre: archivada.nombre, estado: 'en_proceso' }))).toMatchObject({ nombre: archivada.nombre, activa: true });
  });

  it('no se archiva la única etapa activa de un estado', async () => {
    const r = await dueno.herramienta('pedido_etapa_archivar', { id: await etapaId('Entregado') });
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/única etapa/);
    expect((await etapas()).some((e) => e.nombre === 'Entregado')).toBe(true);
  });
});

describe('aislamiento entre empresas', () => {
  it('B no ve ni mueve los pedidos de A, ni con sus ids, ni los lleva a etapas de A', async () => {
    const pA = await pedido('en_proceso');
    const antes = await ver(pA.id);
    const etapaDeA = await etapaId('Acabado');
    const etapaDeB = await etapaId('Impresión', ajeno);
    expect(codigo(await mover(ajeno, pA.id, etapaDeB))).toBe('no_encontrado');
    expect(codigo(await mover(ajeno, pA.id, etapaDeA))).toBe('no_encontrado');
    const pB = await pedido('en_proceso', ajeno, clienteB);
    expect(codigo(await mover(dueno, pB.id, etapaDeA))).toBe('no_encontrado');
    // Un pedido de A hacia una etapa de B: la etapa no existe para A.
    expect(codigo(await mover(dueno, pA.id, etapaDeB))).toBe('no_encontrado');
    expect(await ver(pA.id)).toMatchObject({ etapaId: antes.etapaId, actualizadoEn: antes.actualizadoEn });
    expect(datos(await ajeno.herramienta('pedidos_listar', { estado: 'todos' })).items.some((x: any) => x.id === pA.id)).toBe(false);
  });

  it('B no puede configurar ni archivar las etapas de A', async () => {
    const id = await etapaId('Acabado');
    expect(codigo(await ajeno.herramienta('pedido_etapa_archivar', { id }))).toBe('no_encontrado');
    expect(codigo(await ajeno.herramienta('pedido_etapa_guardar', { id, nombre: 'Robada' }))).toBe('no_encontrado');
    expect((await etapas()).find((e) => e.id === id)).toMatchObject({ nombre: 'Acabado', activa: true });
  });

  it('la base tampoco deja que una empresa apunte a las etapas de otra', async () => {
    const de = await etapaId('Impresión', ajeno);
    const pA = await pedido('en_proceso');
    await expect(
      comoEmpresa(appPool, empresaA, (c) => c.query('update ordenes.pedidos set etapa_id = $1 where id = $2', [de, pA.id]), { confirmar: true }),
    ).rejects.toThrow(/viola la llave foránea|violates foreign key/i);
  });
});

describe('el historial no se edita', () => {
  it('el evento de etapa no se modifica ni se borra, ni siquiera con acceso a la base de la empresa', async () => {
    const p = await pedido('en_proceso');
    await mover(dueno, p.id, await etapaId('Acabado'));
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query(`update ordenes.pedido_eventos set nota = 'x' where pedido_id = $1 and tipo = 'etapa'`, [p.id]))).rejects.toThrow();
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query(`delete from ordenes.pedido_eventos where pedido_id = $1`, [p.id]))).rejects.toThrow();
    expect((await ver(p.id)).historial.some((e: any) => e.tipo === 'etapa')).toBe(true);
  });

  it('las etapas no se borran', async () => {
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query('delete from ordenes.pedido_etapas'))).rejects.toThrow();
  });
});
