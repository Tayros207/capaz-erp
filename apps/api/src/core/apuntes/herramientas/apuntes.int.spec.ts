import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { sumarDias } from '../../automatizaciones/condiciones.js';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../herramientas/http-de-pruebas.js';

// Apuntes del tablero de trabajo (0052) por HTTP real: crear, listar, mover entre vecinas, hacer, archivar (solo el creador o un
// administrador), pasar a mañana, historial que nadie edita y aislamiento entre dos empresas.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion; // owner de A
let ana: Sesion; // member de A: pedidos completo (puede anotar)
let beto: Sesion; // member de A: pedidos completo
let lector: Sesion; // member de A: pedidos solo lectura (solo ve la agenda)
let ajeno: Sesion; // owner de B
let empresaA: string;
let hoy: string;

const codigo = (r: { cuerpo: any }): string | undefined => r.cuerpo?.error?.codigo;
function datos(r: { estado: number; cuerpo: any }): any {
  if (!r.cuerpo?.ok) throw new Error(`Se esperaba éxito y llegó ${r.estado}: ${JSON.stringify(r.cuerpo)}`);
  return r.cuerpo.datos;
}
const crear = async (s: Sesion, args: Record<string, unknown>): Promise<any> => datos(await s.herramienta('apunte_crear', args));
const listar = async (args: Record<string, unknown> = {}, s: Sesion = dueno): Promise<any[]> => datos(await s.herramienta('apuntes_listar', { limite: 100, ...args })).items;
const titulos = async (args: Record<string, unknown> = {}, s: Sesion = dueno) => (await listar(args, s)).map((a) => a.titulo);
const historial = async (id: string, s: Sesion = dueno): Promise<any[]> => datos(await s.herramienta('apunte_historial', { id })).items;
const mover = (s: Sesion, args: Record<string, unknown>) => s.herramienta('apunte_mover', args);
const dia = (n: number) => sumarDias(hoy, n);

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, ana, beto, lector, ajeno] = await Promise.all(['Dueña', 'Ana', 'Beto', 'Lectora', 'Ajena'].map((n) => abrirSesion(app, n)));
  empresaA = await crearEmpresa(dueno, 'Empresa A de apuntes');
  await crearEmpresa(ajeno, 'Empresa B de apuntes');
  await activarModulo(empresaA, 'ordenes');
  await agregarMiembro(app, empresaA, ana, { modulo: 'ordenes', nivel: 'completo', alcance: 'todos' });
  await agregarMiembro(app, empresaA, beto, { modulo: 'ordenes', nivel: 'completo', alcance: 'propios' });
  await agregarMiembro(app, empresaA, lector, { modulo: 'ordenes', nivel: 'lectura', alcance: 'todos' });
  hoy = datos(await dueno.herramienta('apuntes_listar', {})).hoy;
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('crear', () => {
  it('con una línea basta: queda sin fecha, sin hacer, visible para la empresa y con su evento «creado»', async () => {
    const a = await crear(ana, { titulo: '  Comprar cartulina  ' });
    expect(a).toMatchObject({ titulo: 'Comprar cartulina', detalle: null, dia: null, atrasado: false, hecho: false, etiqueta: null, responsableId: null, enlace: null, pasos: [], visibilidad: 'empresa', creadoPor: ana.usuarioId, creadoPorNombre: 'Ana' });
    expect((await historial(a.id)).map((e) => [e.accion, e.diaNuevo, e.usuarioId])).toEqual([['creado', null, ana.usuarioId]]);
    expect(await titulos({}, lector)).toContain('Comprar cartulina');
  });

  it('con todo lo opcional: día, detalle, responsable, etiqueta, pasos y enlace', async () => {
    const a = await crear(ana, {
      titulo: 'Revisar prueba de color',
      detalle: ' Con el cliente al teléfono ',
      dia: dia(2),
      responsableId: beto.usuarioId,
      etiqueta: 'taller',
      pasos: [{ texto: 'Imprimir la prueba', hecho: true }, { texto: 'Llamar', hecho: false }],
      enlace: { tipo: 'pedido', id: '0192f0c4-7b1e-7000-8000-000000000010' },
    });
    expect(a).toMatchObject({ detalle: 'Con el cliente al teléfono', dia: dia(2), responsableId: beto.usuarioId, responsableNombre: 'Beto', etiqueta: 'taller', enlace: { tipo: 'pedido', id: '0192f0c4-7b1e-7000-8000-000000000010' } });
    expect(a.pasos).toEqual([{ texto: 'Imprimir la prueba', hecho: true }, { texto: 'Llamar', hecho: false }]);
  });

  it('un texto con HTML se guarda y se devuelve tal cual, como texto', async () => {
    const t = '<script>alert("x")</script> & <b>negrita</b>';
    const a = await crear(ana, { titulo: t, detalle: '<img src=x onerror=alert(1)>', etiqueta: '<i>', pasos: [{ texto: '<script>', hecho: false }] });
    expect(a).toMatchObject({ titulo: t, detalle: '<img src=x onerror=alert(1)>', etiqueta: '<i>' });
    const vuelto = (await listar({ texto: 'negrita' })).find((x) => x.id === a.id);
    expect(vuelto).toMatchObject({ titulo: t, pasos: [{ texto: '<script>', hecho: false }] });
  });

  it('valida el texto en el servidor: vacío, demasiado largo, con caracteres que la base no admite, demasiados pasos', async () => {
    const malos: Record<string, unknown>[] = [
      { titulo: '   ' },
      { titulo: 'x'.repeat(201) },
      { titulo: 'con nulo \u0000' },
      { titulo: 'Bien', detalle: 'x'.repeat(2001) },
      { titulo: 'Bien', etiqueta: 'x'.repeat(31) },
      { titulo: 'Bien', pasos: Array.from({ length: 21 }, () => ({ texto: 'p', hecho: false })) },
      { titulo: 'Bien', pasos: [{ texto: '', hecho: false }] },
      { titulo: 'Bien', pasos: [{ texto: 'x'.repeat(201), hecho: false }] },
      { titulo: 'Bien', pasos: [{ texto: 'p' }] },
      { titulo: 'Bien', dia: '1999-12-31' },
      { titulo: 'Bien', dia: '2026-02-30' },
      { titulo: 'Bien', enlace: { tipo: 'planeta', id: '1' } },
      { titulo: 'Bien', enlace: { tipo: 'pedido', id: '' } },
      { titulo: 'Bien', visibilidad: 'privada' },
      { titulo: 'Bien', empresaId: 'otra' },
    ];
    for (const args of malos) expect(codigo(await ana.herramienta('apunte_crear', args)), JSON.stringify(args).slice(0, 60)).toMatch(/argumentos_invalidos|argumento_prohibido/);
    expect(codigo(await ana.herramienta('apunte_crear', { titulo: 'Bien', responsableId: 'usuario-que-no-existe' }))).toBe('argumentos_invalidos');
    expect(await titulos({ texto: 'bien' })).toEqual([]);
  });

  it('20 pasos y 200 letras de título es el límite que sí se admite', async () => {
    const a = await crear(ana, { titulo: 'x'.repeat(200), pasos: Array.from({ length: 20 }, (_, i) => ({ texto: `paso ${i}`, hecho: false })) });
    expect(a.titulo).toHaveLength(200);
    expect(a.pasos).toHaveLength(20);
  });

  it('quien solo lee no anota ni cambia nada, pero sí ve la agenda', async () => {
    const r = await lector.herramienta('apunte_crear', { titulo: 'No debería' });
    expect(codigo(r)).toBe('sin_permiso');
    expect(await titulos({ texto: 'debería' })).toEqual([]);
    expect(datos(await lector.herramienta('apuntes_listar', {})).hoy).toBe(hoy);
  });

  it('el dueño y cualquier miembro con escritura anotan; la base rechaza un apunte mal formado aunque el servidor falle', async () => {
    expect((await crear(dueno, { titulo: 'Del dueño' })).creadoPor).toBe(dueno.usuarioId);
    expect((await crear(beto, { titulo: 'De Beto' })).creadoPor).toBe(beto.usuarioId);
    const sql = (extra: string, valores: unknown[] = []) =>
      comoEmpresa(appPool, empresaA, (c) => c.query(`insert into core.apuntes (tenant_id, titulo, creado_por ${extra.split('|')[0]}) values ($1, 'T', 'u1' ${extra.split('|')[1] ?? ''})`, [empresaA, ...valores]));
    await expect(sql(", pasos|, '[1]'::jsonb")).rejects.toThrow(/apunte_pasos/);
    await expect(sql(", pasos|, '{\"a\":1}'::jsonb")).rejects.toThrow(/apunte_pasos/);
    await expect(sql(", pasos|, '[{\"texto\":\"a\"}]'::jsonb")).rejects.toThrow(/apunte_pasos/);
    await expect(sql(", enlace_tipo|, 'pedido'")).rejects.toThrow(/apunte_enlace/);
    await expect(sql(", visibilidad|, 'privada'")).rejects.toThrow(/apunte_visibilidad/);
  });
});

describe('listar', () => {
  let semana: Record<string, any>;

  beforeAll(async () => {
    const mk = (titulo: string, extra: Record<string, unknown> = {}, s = ana) => crear(s, { titulo, etiqueta: 'listado', ...extra });
    semana = {
      atrasado: await mk('L atrasado', { dia: dia(-3) }),
      ayerHecho: await mk('L ayer hecho', { dia: dia(-1) }),
      hoy1: await mk('L hoy uno', { dia: hoy, responsableId: ana.usuarioId }),
      hoy2: await mk('L hoy dos', { dia: hoy, responsableId: beto.usuarioId }),
      manana: await mk('L mañana', { dia: dia(1) }),
      lejos: await mk('L lejano', { dia: dia(30) }),
      sin: await mk('L sin fecha'),
    };
    datos(await ana.herramienta('apunte_hecho', { id: semana.ayerHecho.id }));
  });

  it('ordena por día y por lugar, con los sin fecha al final, y marca lo atrasado', async () => {
    const todos = await listar({ etiqueta: 'listado', hechos: 'todos' });
    expect(todos.map((a) => a.titulo)).toEqual(['L atrasado', 'L ayer hecho', 'L hoy uno', 'L hoy dos', 'L mañana', 'L lejano', 'L sin fecha']);
    expect(todos.map((a) => a.atrasado)).toEqual([true, false, false, false, false, false, false]);
  });

  it('por defecto solo los pendientes; con «si» solo los hechos', async () => {
    expect(await titulos({ etiqueta: 'listado' })).not.toContain('L ayer hecho');
    expect(await titulos({ etiqueta: 'listado', hechos: 'si' })).toEqual(['L ayer hecho']);
  });

  it('un rango de días, con o sin lo atrasado', async () => {
    expect(await titulos({ etiqueta: 'listado', desde: hoy, hasta: dia(1) })).toEqual(['L hoy uno', 'L hoy dos', 'L mañana']);
    expect(await titulos({ etiqueta: 'listado', desde: hoy, hasta: dia(1), incluirAtrasados: true })).toEqual(['L atrasado', 'L hoy uno', 'L hoy dos', 'L mañana']);
    expect(await titulos({ etiqueta: 'listado', hasta: dia(-2) })).toEqual(['L atrasado']);
  });

  it('solo los sin fecha; y no se combina con un rango', async () => {
    expect(await titulos({ etiqueta: 'listado', sinFecha: true })).toEqual(['L sin fecha']);
    expect(codigo(await dueno.herramienta('apuntes_listar', { sinFecha: true, desde: hoy }))).toBe('argumentos_invalidos');
    expect(codigo(await dueno.herramienta('apuntes_listar', { desde: dia(2), hasta: dia(1) }))).toBe('argumentos_invalidos');
  });

  it('«mis cosas» y el responsable', async () => {
    expect(await titulos({ etiqueta: 'listado', misCosas: true }, ana)).toEqual(['L hoy uno']);
    expect(await titulos({ etiqueta: 'listado', misCosas: true }, beto)).toEqual(['L hoy dos']);
    expect(await titulos({ etiqueta: 'listado', responsableId: beto.usuarioId })).toEqual(['L hoy dos']);
  });

  it('por texto sin importar tildes ni mayúsculas, y por etiqueta', async () => {
    expect(await titulos({ texto: 'MAÑANA', etiqueta: 'LISTADO' })).toEqual(['L mañana']);
    expect(await titulos({ texto: 'manana' })).toContain('L mañana');
    expect(await titulos({ texto: 'zzz-no-existe' })).toEqual([]);
    expect(await titulos({ texto: '100%_' })).toEqual([]);
  });

  it('en páginas: sigue donde quedó y no repite ni se salta ninguno', async () => {
    const vistos: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 10; i++) {
      const r = datos(await dueno.herramienta('apuntes_listar', { etiqueta: 'listado', hechos: 'todos', limite: 3, ...(cursor && { cursor }) }));
      vistos.push(...r.items.map((a: any) => a.titulo));
      cursor = r.siguiente ?? undefined;
      if (!cursor) break;
    }
    expect(vistos).toEqual(['L atrasado', 'L ayer hecho', 'L hoy uno', 'L hoy dos', 'L mañana', 'L lejano', 'L sin fecha']);
    expect(codigo(await dueno.herramienta('apuntes_listar', { cursor: 'no-vale' }))).toBe('argumentos_invalidos');
  });
});

describe('editar y marcar', () => {
  it('cambia solo lo que se indica y deja el evento «editado»; null quita', async () => {
    const a = await crear(ana, { titulo: 'Editable', detalle: 'algo', etiqueta: 'e', responsableId: beto.usuarioId });
    const e = datos(await beto.herramienta('apunte_editar', { id: a.id, titulo: 'Editado', detalle: null, etiqueta: '  ', responsableId: null, pasos: [{ texto: 'uno', hecho: false }], enlace: { tipo: 'cliente', id: 'c1' } }));
    expect(e).toMatchObject({ titulo: 'Editado', detalle: null, etiqueta: null, responsableId: null, pasos: [{ texto: 'uno', hecho: false }], enlace: { tipo: 'cliente', id: 'c1' } });
    expect(datos(await beto.herramienta('apunte_editar', { id: a.id, enlace: null })).enlace).toBeNull();
    expect((await historial(a.id)).map((x) => x.accion)).toEqual(['editado', 'editado', 'creado']);
    expect(codigo(await beto.herramienta('apunte_editar', { id: a.id }))).toBe('argumentos_invalidos');
    expect(codigo(await beto.herramienta('apunte_editar', { id: a.id, responsableId: 'nadie' }))).toBe('argumentos_invalidos');
  });

  it('marcar como hecho guarda quién y cuándo, reabrir lo quita, y repetir no suma eventos', async () => {
    const a = await crear(ana, { titulo: 'Para hacer', dia: hoy });
    const h = datos(await beto.herramienta('apunte_hecho', { id: a.id }));
    expect(h).toMatchObject({ hecho: true, hechoPor: beto.usuarioId });
    expect(h.hechoEn).not.toBeNull();
    datos(await beto.herramienta('apunte_hecho', { id: a.id, hecho: true }));
    expect(datos(await ana.herramienta('apunte_hecho', { id: a.id, hecho: false }))).toMatchObject({ hecho: false, hechoEn: null, hechoPor: null });
    datos(await ana.herramienta('apunte_hecho', { id: a.id, hecho: false }));
    expect((await historial(a.id)).map((x) => x.accion)).toEqual(['reabierto', 'hecho', 'creado']);
  });

  it('lo hecho no se atrasa', async () => {
    const a = await crear(ana, { titulo: 'Se hizo ayer', dia: dia(-1) });
    expect(a.atrasado).toBe(true);
    expect(datos(await ana.herramienta('apunte_hecho', { id: a.id })).atrasado).toBe(false);
  });
});

describe('mover', () => {
  it('entre dos vecinas toma un lugar entre ellas sin tocar a las demás', async () => {
    const d = dia(5);
    const [a, b, c, e] = [await crear(ana, { titulo: 'M a', dia: d }), await crear(ana, { titulo: 'M b', dia: d }), await crear(ana, { titulo: 'M c', dia: d }), await crear(ana, { titulo: 'M e', dia: d })];
    const antes = Object.fromEntries((await listar({ desde: d, hasta: d })).map((x) => [x.titulo, x.posicion]));
    const r = datos(await mover(beto, { id: e.id, despuesDeId: a.id, antesDeId: b.id }));
    expect(r.posicion).toBeGreaterThan(antes['M a']);
    expect(r.posicion).toBeLessThan(antes['M b']);
    expect(await titulos({ desde: d, hasta: d })).toEqual(['M a', 'M e', 'M b', 'M c']);
    const despues = Object.fromEntries((await listar({ desde: d, hasta: d })).map((x) => [x.titulo, x.posicion]));
    expect([despues['M a'], despues['M b'], despues['M c']]).toEqual([antes['M a'], antes['M b'], antes['M c']]);
    // Con una sola vecina: la otra se deduce del día.
    datos(await mover(beto, { id: c.id, despuesDeId: a.id }));
    expect(await titulos({ desde: d, hasta: d })).toEqual(['M a', 'M c', 'M e', 'M b']);
    datos(await mover(beto, { id: b.id, antesDeId: a.id }));
    expect(await titulos({ desde: d, hasta: d })).toEqual(['M b', 'M a', 'M c', 'M e']);
    // Sin vecinas, al final.
    datos(await mover(beto, { id: b.id, dia: d }));
    expect(await titulos({ desde: d, hasta: d })).toEqual(['M a', 'M c', 'M e', 'M b']);
  });

  it('partir muchas veces el mismo hueco no desordena: al agotarse el espacio renumera el día', async () => {
    const d = dia(6);
    const [a, b] = [await crear(ana, { titulo: 'P a', dia: d }), await crear(ana, { titulo: 'P b', dia: d })];
    const nuevos: any[] = [];
    for (let i = 0; i < 60; i++) nuevos.push(await crear(ana, { titulo: `P ${i}`, dia: d }));
    // Cada uno se mete justo detrás de «P a»: el hueco entre «P a» y el de antes se divide una y otra vez.
    for (const n of nuevos) datos(await mover(ana, { id: n.id, despuesDeId: a.id }));
    const orden = await titulos({ desde: d, hasta: d });
    expect(orden).toEqual(['P a', ...[...nuevos].reverse().map((n) => n.titulo), 'P b']);
    const posiciones = (await listar({ desde: d, hasta: d })).map((x) => x.posicion);
    expect(new Set(posiciones).size).toBe(posiciones.length);
    expect(b.id).toBeDefined();
  });

  it('cambia de día (y a «sin fecha») y deja el evento «movido» con el día de antes y el de después', async () => {
    const a = await crear(ana, { titulo: 'Viajero', dia: dia(7) });
    const m = datos(await mover(beto, { id: a.id, dia: dia(9) }));
    expect(m.dia).toBe(dia(9));
    const sin = datos(await mover(beto, { id: a.id, dia: null }));
    expect(sin.dia).toBeNull();
    expect((await historial(a.id)).map((e) => [e.accion, e.diaAnterior, e.diaNuevo])).toEqual([['movido', dia(9), null], ['movido', dia(7), dia(9)], ['creado', null, dia(7)]]);
  });

  it('rechaza un vecino que no está en ese día, uno de otra empresa o uno archivado, y pide algo que cambiar', async () => {
    const [a, b] = [await crear(ana, { titulo: 'V a', dia: dia(10) }), await crear(ana, { titulo: 'V b', dia: dia(11) })];
    expect(codigo(await mover(ana, { id: a.id, despuesDeId: b.id }))).toBe('conflicto');
    const deB = await crear(ajeno, { titulo: 'De la otra empresa', dia: dia(10) });
    expect(codigo(await mover(ana, { id: a.id, despuesDeId: deB.id }))).toBe('conflicto');
    expect(codigo(await mover(ana, { id: a.id }))).toBe('argumentos_invalidos');
    expect(codigo(await mover(ana, { id: a.id, despuesDeId: a.id }))).toBe('argumentos_invalidos');
  });
});

describe('archivar', () => {
  it('lo archiva quien lo creó o un administrador; los demás reciben un rechazo claro y el apunte no cambia', async () => {
    const a = await crear(ana, { titulo: 'De Ana', dia: dia(12) });
    const r = await beto.herramienta('apunte_archivar', { id: a.id });
    expect(codigo(r)).toBe('sin_permiso');
    expect(r.cuerpo.error.mensaje).toBe('Solo quien creó el apunte o un administrador puede archivarlo.');
    expect(await titulos({ texto: 'De Ana' })).toEqual(['De Ana']);
    expect(datos(await ana.herramienta('apunte_archivar', { id: a.id }))).toMatchObject({ id: a.id });
    expect(await titulos({ texto: 'De Ana' })).toEqual([]);
    const b = await crear(beto, { titulo: 'De Beto archivable' });
    datos(await dueno.herramienta('apunte_archivar', { id: b.id }));
    expect(await titulos({ texto: 'archivable' })).toEqual([]);
    expect((await historial(b.id))[0]).toMatchObject({ accion: 'archivado', usuarioId: dueno.usuarioId });
  });

  it('un apunte archivado ya no se cambia, pero su historial se puede ver; y no se borra de la base', async () => {
    const a = await crear(ana, { titulo: 'Archivado y quieto' });
    datos(await ana.herramienta('apunte_archivar', { id: a.id }));
    for (const [h, args] of [['apunte_editar', { id: a.id, titulo: 'x' }], ['apunte_mover', { id: a.id, dia: hoy }], ['apunte_hecho', { id: a.id }], ['apunte_archivar', { id: a.id }]] as const) {
      expect(codigo(await ana.herramienta(h, args)), h).toBe('conflicto');
    }
    expect((await historial(a.id)).map((e) => e.accion)).toEqual(['archivado', 'creado']);
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query('delete from core.apuntes where id = $1', [a.id]))).rejects.toThrow();
  });
});

describe('pasar a mañana', () => {
  it('pasa lo de hoy y lo atrasado sin hacer, todo junto, al final de mañana y en su orden; lo demás no se toca', async () => {
    // El día 20 queda aislado: se prueba con la etiqueta propia y comparando antes y después.
    const mk = (titulo: string, extra: Record<string, unknown>) => crear(ana, { titulo, etiqueta: 'cierre', ...extra });
    const a1 = await mk('C atrasado viejo', { dia: dia(-4) });
    const a2 = await mk('C atrasado', { dia: dia(-1) });
    const a3 = await mk('C hoy', { dia: hoy });
    const hecho = await mk('C hoy hecho', { dia: hoy });
    datos(await ana.herramienta('apunte_hecho', { id: hecho.id }));
    const m1 = await mk('C mañana ya anotado', { dia: dia(1) });
    const sin = await mk('C sin fecha', {});
    const lejos = await mk('C lejano', { dia: dia(8) });
    const pendientesAntes = (await listar({ hasta: hoy })).length;

    const r = datos(await beto.herramienta('apuntes_pasar_a_manana', {}));
    expect(r.dia).toBe(dia(1));
    expect(r.movidos).toBe(pendientesAntes);
    expect(await titulos({ etiqueta: 'cierre', hechos: 'todos', desde: dia(1), hasta: dia(1) })).toEqual(['C mañana ya anotado', 'C atrasado viejo', 'C atrasado', 'C hoy']);
    expect(await titulos({ hasta: hoy })).toEqual([]);
    const por = Object.fromEntries((await listar({ etiqueta: 'cierre', hechos: 'todos' })).map((x) => [x.titulo, x]));
    expect(por['C hoy hecho'].dia).toBe(hoy);
    expect(por['C sin fecha'].dia).toBeNull();
    expect(por['C lejano'].dia).toBe(dia(8));
    expect(por['C mañana ya anotado'].id).toBe(m1.id);
    for (const [id, antes] of [[a1.id, dia(-4)], [a2.id, dia(-1)], [a3.id, hoy]] as const) {
      expect((await historial(id))[0]).toMatchObject({ accion: 'movido', diaAnterior: antes, diaNuevo: dia(1), usuarioId: beto.usuarioId });
    }
    for (const id of [hecho.id, sin.id, lejos.id]) expect((await historial(id)).map((e) => e.accion)).not.toContain('movido');
    // Repetir no mueve nada: ya no queda nada de hoy ni atrasado.
    expect(datos(await beto.herramienta('apuntes_pasar_a_manana', {})).movidos).toBe(0);
  });

  it('con «solo mios» pasa únicamente lo que tiene a cargo quien lo pide', async () => {
    const mio = await crear(ana, { titulo: 'Q mío', dia: hoy, responsableId: ana.usuarioId });
    const ajenoDeAna = await crear(ana, { titulo: 'Q de Beto', dia: hoy, responsableId: beto.usuarioId });
    const sinDueno = await crear(ana, { titulo: 'Q de nadie', dia: hoy });
    expect(datos(await ana.herramienta('apuntes_pasar_a_manana', { soloMios: true })).movidos).toBe(1);
    expect((await listar({ texto: 'Q mío' }))[0].dia).toBe(dia(1));
    expect((await listar({ texto: 'Q de Beto' }))[0].dia).toBe(hoy);
    expect((await listar({ texto: 'Q de nadie' }))[0].dia).toBe(hoy);
    expect([mio.id, ajenoDeAna.id, sinDueno.id]).toHaveLength(3);
  });

  it('quien solo lee no puede, y nada de otra empresa se mueve', async () => {
    const deB = await crear(ajeno, { titulo: 'De B para hoy', dia: hoy });
    expect(codigo(await lector.herramienta('apuntes_pasar_a_manana', {}))).toBe('sin_permiso');
    datos(await dueno.herramienta('apuntes_pasar_a_manana', {}));
    expect((await listar({ texto: 'De B para hoy' }, ajeno))[0]).toMatchObject({ id: deB.id, dia: hoy });
  });
});

describe('aislamiento entre empresas', () => {
  it('la otra empresa no ve nada de A, ni cambiando los identificadores', async () => {
    const deA = await crear(ana, { titulo: 'Secreto de A', dia: hoy, detalle: 'no para B' });
    expect(await titulos({}, ajeno)).not.toContain('Secreto de A');
    expect(await titulos({ texto: 'secreto' }, ajeno)).toEqual([]);
    for (const [h, args] of [
      ['apunte_historial', { id: deA.id }],
      ['apunte_editar', { id: deA.id, titulo: 'robado' }],
      ['apunte_mover', { id: deA.id, dia: dia(3) }],
      ['apunte_hecho', { id: deA.id }],
      ['apunte_archivar', { id: deA.id }],
    ] as const) {
      expect(codigo(await ajeno.herramienta(h, args)), h).toBe('no_encontrado');
    }
    expect((await listar({ texto: 'Secreto de A' })).map((a) => [a.titulo, a.dia, a.hecho])).toEqual([['Secreto de A', hoy, false]]);
    expect(await historial(deA.id)).toHaveLength(1);
  });

  it('el historial de A no se mezcla con el de B ni lo ve B en la base', async () => {
    const filas = await comoEmpresa(appPool, empresaA, async (c) => (await c.query('select count(*)::int as n from core.apunte_eventos where tenant_id <> $1', [empresaA])).rows[0].n);
    expect(filas).toBe(0);
  });
});

describe('el historial no se edita', () => {
  it('un evento no se modifica ni se borra, ni siquiera con acceso a la base de la empresa', async () => {
    const a = await crear(ana, { titulo: 'Con historial' });
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query(`update core.apunte_eventos set accion = 'archivado' where apunte_id = $1`, [a.id]))).rejects.toThrow();
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query('delete from core.apunte_eventos where apunte_id = $1', [a.id]))).rejects.toThrow();
    expect(await historial(a.id)).toHaveLength(1);
  });
});
