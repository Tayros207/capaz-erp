import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSesion, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { codigoDe, confirmando, datosDe, diaMas, HOY } from './pruebas-de-registro.js';

// `movimientos_listar` por HTTP real: cada abono dice de qué deuda es (código y concepto) y la vista «Por trabajo»
// (`agrupar`) junta los pagos vigentes de una deuda en una fila, con el mismo orden y cursor `(fecha, id)`.

let app: AppDePruebas;
let dueno: Sesion; // owner de A
let vendedor: Sesion; // member de A: completo; pasa a alcance «propios» en la última parte
let ajeno: Sesion; // owner de B
let A: string;
let caja: string;
let bcp: string;
const deudas: Record<'X' | 'Y' | 'Z' | 'W', any> = {} as never;
const abonos: Record<string, any> = {};
const sueltos: Record<string, any> = {};

const listar = (s: Sesion, args: Record<string, unknown> = {}) => datosDe(s, 'movimientos_listar', { limite: 100, ...args });
const abonar = (s: Sesion, id: string, montoCentimos: number, extra: Record<string, unknown> = {}) => datosDe(s, 'deuda_abonar', { id, montoCentimos, ...extra });
const anular = (s: Sesion, id: string) => confirmando(s, 'movimiento_anular', { id, motivo: 'Se anotó dos veces' });

async function todasLasPaginas(s: Sesion, args: Record<string, unknown>): Promise<any[]> {
  const items: any[] = [];
  let cursor: string | null = null;
  do {
    const p: any = await datosDe(s, 'movimientos_listar', { ...args, ...(cursor && { cursor }) });
    items.push(...p.items);
    cursor = p.siguiente;
  } while (cursor);
  return items;
}

/** Lo que debe salir «Por trabajo»: de la lista plana (más reciente primero), cada deuda solo en su primera aparición. */
function agrupadaDesdePlana(plana: readonly any[]): string[] {
  const vistas = new Set<string>();
  return plana.filter((m) => !m.deudaId || (!vistas.has(m.deudaId) && vistas.add(m.deudaId))).map((m) => m.id);
}
const filaDe = (items: readonly any[], deudaId: string) => items.filter((m) => m.deudaId === deudaId);
const montoDeFila = (m: any) => (m.grupo ? m.grupo.sumaCentimos : m.montoCentimos);
const porTexto = (a: string, b: string) => a.localeCompare(b);

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, vendedor, ajeno] = await Promise.all(['Dueña', 'Vendedora', 'Ajena'].map((n) => abrirSesion(app, n)));
  A = await crearEmpresa(dueno, 'Por trabajo A');
  await crearEmpresa(ajeno, 'Por trabajo B');
  await agregarMiembro(app, A, vendedor, { modulo: 'registro', nivel: 'completo', alcance: 'todos' });
  await datosDe(dueno, 'registro_iniciar');
  caja = (await datosDe(dueno, 'cuentas_listar')).items[0].id;
  bcp = (await datosDe(dueno, 'cuenta_crear', { nombre: 'BCP Soles', tipo: 'banco' })).id;
  const cliente = (await datosDe(dueno, 'clientes_crear', { nombre: 'Imprenta Lima' })).id;
  const proveedor = (await datosDe(dueno, 'clientes_crear', { nombre: 'Papelera Sur' })).id;
  const deuda = (extra: Record<string, unknown>) => datosDe(dueno, 'deuda_crear', { tipo: 'por_cobrar', contactoId: cliente, fecha: diaMas(-5), ...extra });

  deudas.X = await deuda({ concepto: 'Banner 3x2 con ojales', totalCentimos: 100_000 });
  abonos.x1 = (await abonar(dueno, deudas.X.id, 20_000, { fecha: diaMas(-3), cuentaId: caja })).movimiento;
  abonos.x2 = (await abonar(dueno, deudas.X.id, 30_000, { fecha: diaMas(-1), cuentaId: bcp, medioDePago: 'yape' })).movimiento;
  abonos.x3 = (await abonar(dueno, deudas.X.id, 10_000, { fecha: HOY.dia, cuentaId: caja, descripcion: 'Pago en mostrador' })).movimiento;
  abonos.x4 = (await abonar(dueno, deudas.X.id, 5_000, { fecha: HOY.dia, cuentaId: caja })).movimiento;
  await anular(dueno, abonos.x4.id);

  deudas.Y = await deuda({ concepto: 'Volantes A5', totalCentimos: 50_000 });
  abonos.y1 = (await abonar(dueno, deudas.Y.id, 10_000, { fecha: diaMas(-2), cuentaId: caja })).movimiento;
  await anular(dueno, abonos.y1.id);

  deudas.Z = await datosDe(dueno, 'deuda_crear', { tipo: 'por_pagar', contactoId: proveedor, concepto: 'Papel couché', totalCentimos: 80_000, fecha: diaMas(-5) });
  abonos.z1 = (await abonar(dueno, deudas.Z.id, 30_000, { fecha: diaMas(-2), cuentaId: caja })).movimiento;
  abonos.z2 = (await abonar(dueno, deudas.Z.id, 20_000, { fecha: HOY.dia, cuentaId: caja, medioDePago: 'transferencia' })).movimiento;

  const conAdelanto = await datosDe(dueno, 'deuda_crear_con_adelanto', { tipo: 'por_cobrar', contactoId: cliente, concepto: 'Tarjetas de presentación', totalCentimos: 40_000, adelantoCentimos: 15_000, cuentaId: caja });
  deudas.W = conAdelanto.deuda;
  abonos.w1 = conAdelanto.movimiento;

  sueltos.ingreso = await datosDe(dueno, 'movimiento_registrar', { tipo: 'ingreso', montoCentimos: 12_000, cuentaId: caja });
  sueltos.egreso = await datosDe(dueno, 'movimiento_registrar', { tipo: 'egreso', montoCentimos: 4_000, fecha: diaMas(-1), cuentaId: caja });
  sueltos.transferencia = await datosDe(dueno, 'cuentas_transferir', { origenId: caja, destinoId: bcp, montoCentimos: 7_000 });
});
afterAll(async () => {
  await app.cerrar();
});

describe('cada abono dice de qué deuda es', () => {
  it('deuda_abonar, deuda_crear_con_adelanto, movimiento_ver y movimientos_listar traen el código y el concepto; un suelto, null', async () => {
    expect(abonos.x1).toMatchObject({ deudaId: deudas.X.id, deudaCodigo: deudas.X.codigo, deudaConcepto: 'Banner 3x2 con ojales' });
    expect(abonos.w1).toMatchObject({ deudaId: deudas.W.id, deudaCodigo: deudas.W.codigo, deudaConcepto: 'Tarjetas de presentación' });
    expect(abonos.z1.deudaCodigo).toMatch(/^CXP-/);
    expect(await datosDe(dueno, 'movimiento_ver', { id: abonos.x1.id })).toMatchObject({ deudaCodigo: deudas.X.codigo, deudaConcepto: 'Banner 3x2 con ojales' });
    const plana = (await listar(dueno)).items;
    expect(plana.find((m: any) => m.id === abonos.x3.id)).toMatchObject({ deudaCodigo: deudas.X.codigo, deudaConcepto: 'Banner 3x2 con ojales', descripcion: 'Pago en mostrador', grupo: null });
    expect(plana.find((m: any) => m.id === sueltos.ingreso.id)).toMatchObject({ deudaId: null, deudaCodigo: null, deudaConcepto: null, grupo: null });
    expect(sueltos.transferencia.egreso).toMatchObject({ deudaCodigo: null, deudaConcepto: null });
    expect((await datosDe(dueno, 'deuda_ver', { id: deudas.X.id })).abonos.every((m: any) => m.deudaCodigo === deudas.X.codigo)).toBe(true);
  });

  it('sin agrupar (por defecto) cada abono vigente es su propia fila', async () => {
    const plana = (await listar(dueno)).items;
    expect(filaDe(plana, deudas.X.id).map((m: any) => m.id)).toEqual([abonos.x3.id, abonos.x2.id, abonos.x1.id]);
    expect(plana.every((m: any) => m.grupo === null)).toBe(true);
  });
});

describe('«Por trabajo» (agrupar)', () => {
  it('una fila por deuda (su pago vigente más reciente) con lo que junta; los sueltos y las transferencias como siempre', async () => {
    const plana = (await listar(dueno)).items;
    const agrupada = (await listar(dueno, { agrupar: true })).items;
    expect(agrupada.map((m: any) => m.id)).toEqual(agrupadaDesdePlana(plana));
    expect(filaDe(agrupada, deudas.X.id)).toEqual([
      expect.objectContaining({
        id: abonos.x3.id,
        grupo: { tipo: 'por_cobrar', pagos: 3, sumaCentimos: 60_000, pagosEnTotal: 3, cuentas: ['BCP Soles', 'Caja'], medios: ['efectivo', 'yape'], totalCentimos: 100_000, saldoCentimos: 40_000 },
      }),
    ]);
    expect(filaDe(agrupada, deudas.Z.id)).toEqual([
      expect.objectContaining({
        id: abonos.z2.id,
        grupo: { tipo: 'por_pagar', pagos: 2, sumaCentimos: 50_000, pagosEnTotal: 2, cuentas: ['Caja'], medios: ['efectivo', 'transferencia'], totalCentimos: 80_000, saldoCentimos: 30_000 },
      }),
    ]);
    expect(filaDe(agrupada, deudas.W.id)).toEqual([expect.objectContaining({ id: abonos.w1.id, grupo: expect.objectContaining({ pagos: 1, pagosEnTotal: 1, sumaCentimos: 15_000, saldoCentimos: 25_000 }) })]);
    // La deuda con todos sus abonos anulados no sale; los sueltos y las dos patas de la transferencia, sí y sin grupo.
    expect(filaDe(agrupada, deudas.Y.id)).toEqual([]);
    const sinDeuda = agrupada.filter((m: any) => !m.deudaId);
    expect(sinDeuda.map((m: any) => m.id).sort(porTexto)).toEqual([sueltos.ingreso.id, sueltos.egreso.id, sueltos.transferencia.egreso.id, sueltos.transferencia.ingreso.id].sort(porTexto));
    expect(sinDeuda.every((m: any) => m.grupo === null)).toBe(true);
    // Lo que suman las filas es lo mismo que suma la lista plana.
    expect(agrupada.reduce((t: number, m: any) => t + montoDeFila(m), 0)).toBe(plana.reduce((t: number, m: any) => t + m.montoCentimos, 0));
  });

  it('por páginas: ninguna deuda se repite ni se pierde y el orden es el mismo', async () => {
    const entera = (await listar(dueno, { agrupar: true })).items;
    for (const limite of [1, 2, 3]) {
      const paginada = await todasLasPaginas(dueno, { agrupar: true, limite });
      expect(paginada, `límite ${limite}`).toEqual(entera);
    }
  });

  it('las fechas y la cuenta recortan la fila y sus agregados igual que la lista plana', async () => {
    const casos: Array<Record<string, unknown>> = [{ desde: diaMas(-1) }, { hasta: diaMas(-2) }, { cuentaId: bcp }, { tipo: 'egreso' }, { desde: diaMas(-3), hasta: diaMas(-1), cuentaId: caja }];
    for (const filtros of casos) {
      const plana = (await listar(dueno, filtros)).items;
      const agrupada = (await listar(dueno, { ...filtros, agrupar: true })).items;
      expect(agrupada.map((m: any) => m.id), JSON.stringify(filtros)).toEqual(agrupadaDesdePlana(plana));
      expect(agrupada.reduce((t: number, m: any) => t + montoDeFila(m), 0), JSON.stringify(filtros)).toBe(plana.reduce((t: number, m: any) => t + m.montoCentimos, 0));
    }
    const desdeAyer = (await listar(dueno, { desde: diaMas(-1), agrupar: true })).items;
    expect(filaDe(desdeAyer, deudas.X.id)[0]).toMatchObject({ id: abonos.x3.id, grupo: { pagos: 2, sumaCentimos: 40_000, pagosEnTotal: 3, cuentas: ['BCP Soles', 'Caja'] } });
    expect(filaDe(desdeAyer, deudas.Z.id)[0]).toMatchObject({ id: abonos.z2.id, grupo: { pagos: 1, sumaCentimos: 20_000, pagosEnTotal: 2 } });
    const hastaAnteayer = (await listar(dueno, { hasta: diaMas(-2), agrupar: true })).items;
    expect(filaDe(hastaAnteayer, deudas.X.id)[0]).toMatchObject({ id: abonos.x1.id, grupo: { pagos: 1, sumaCentimos: 20_000, pagosEnTotal: 3 } });
    expect(filaDe(hastaAnteayer, deudas.W.id)).toEqual([]);
    const enBcp = (await listar(dueno, { cuentaId: bcp, agrupar: true })).items;
    expect(filaDe(enBcp, deudas.X.id)[0]).toMatchObject({ id: abonos.x2.id, grupo: { pagos: 1, sumaCentimos: 30_000, cuentas: ['BCP Soles'], medios: ['yape'], saldoCentimos: 40_000 } });
    expect(filaDe(enBcp, deudas.Z.id)).toEqual([]);
  });

  it('con anulados o con todos no se agrupa: cada movimiento sale suelto', async () => {
    const todos = (await listar(dueno, { estado: 'todos', agrupar: true })).items;
    // x3 y x4 son de hoy: x4 se anotó después (id mayor) y va primero, como en la lista plana.
    expect(filaDe(todos, deudas.X.id).map((m: any) => m.id)).toEqual([abonos.x4.id, abonos.x3.id, abonos.x2.id, abonos.x1.id]);
    expect(todos.every((m: any) => m.grupo === null)).toBe(true);
    const anulados = (await listar(dueno, { estado: 'anulados', agrupar: true })).items;
    expect(anulados.map((m: any) => m.id).sort(porTexto)).toEqual([abonos.x4.id, abonos.y1.id].sort(porTexto));
    expect(anulados.every((m: any) => m.grupo === null)).toBe(true);
  });

  it('otra empresa no ve nada, tampoco filtrando por la deuda', async () => {
    expect((await listar(ajeno, { agrupar: true })).items).toEqual([]);
    expect((await listar(ajeno, { agrupar: true, deudaId: deudas.X.id })).items).toEqual([]);
  });
});

describe('alcance «propios»: nadie suma lo que no puede ver', () => {
  let P: any;
  let V: any;
  let suyoEnP: any;
  let suyoEnV: any;

  it('cuenta solo sus pagos; total y saldo solo de las deudas que anotó ella', async () => {
    // Con alcance «todos», la vendedora cobra una deuda de la dueña y anota otra suya, que la dueña también cobra.
    P = await datosDe(dueno, 'deuda_crear', { tipo: 'por_cobrar', contactoId: deudas.X.contactoId, concepto: 'Stickers troquelados', totalCentimos: 30_000 });
    await abonar(dueno, P.id, 5_000, { cuentaId: caja });
    suyoEnP = (await abonar(vendedor, P.id, 7_000, { cuentaId: caja })).movimiento;
    V = await datosDe(vendedor, 'deuda_crear', { tipo: 'por_cobrar', contactoId: deudas.X.contactoId, concepto: 'Lona impresa', totalCentimos: 20_000 });
    suyoEnV = (await abonar(vendedor, V.id, 4_000, { cuentaId: caja })).movimiento;
    await abonar(dueno, V.id, 6_000, { cuentaId: caja });
    const r = await dueno.herramienta('miembro_asignar_modulo', { personaId: vendedor.usuarioId, modulo: 'registro', nivel: 'completo', alcance: 'propios' });
    expect(r.cuerpo?.ok).toBe(true);

    const suya = (await listar(vendedor, { agrupar: true })).items;
    expect(suya.map((m: any) => m.id).sort(porTexto)).toEqual([suyoEnP.id, suyoEnV.id].sort(porTexto));
    expect(filaDe(suya, P.id)[0].grupo).toEqual({ tipo: 'por_cobrar', pagos: 1, sumaCentimos: 7_000, pagosEnTotal: 1, cuentas: ['Caja'], medios: ['efectivo'], totalCentimos: null, saldoCentimos: null });
    expect(filaDe(suya, V.id)[0].grupo).toEqual({ tipo: 'por_cobrar', pagos: 1, sumaCentimos: 4_000, pagosEnTotal: 2, cuentas: ['Caja'], medios: ['efectivo'], totalCentimos: 20_000, saldoCentimos: 10_000 });
    // Lo mismo que le deja ver `deuda_ver`: la deuda de la dueña no, la suya con todos sus abonos.
    expect(codigoDe(await vendedor.herramienta('deuda_ver', { id: P.id }))).toBe('no_encontrado');
    expect((await datosDe(vendedor, 'deuda_ver', { id: V.id })).abonos).toHaveLength(2);
  });

  it('la dueña ve las dos deudas con todos sus pagos', async () => {
    const todo = (await listar(dueno, { agrupar: true })).items;
    expect(filaDe(todo, P.id)[0].grupo).toMatchObject({ pagos: 2, sumaCentimos: 12_000, pagosEnTotal: 2, totalCentimos: 30_000, saldoCentimos: 18_000 });
    expect(filaDe(todo, V.id)[0].grupo).toMatchObject({ pagos: 2, sumaCentimos: 10_000, pagosEnTotal: 2, totalCentimos: 20_000, saldoCentimos: 10_000 });
  });
});

describe('el pedido de la deuda de un abono', () => {
  it('un abono de una deuda nacida de un pedido dice su id; el de una deuda a mano, no', async () => {
    const pedidoId = '0192f0c4-7b1e-7000-8000-0000000000aa';
    const contactoId = (await datosDe(dueno, 'clientes_crear', { nombre: 'Colegio Nuevo' })).id;
    const base = { tipo: 'por_cobrar', contactoId, totalCentimos: 5_000 };
    const dePedido = await datosDe(dueno, 'deuda_crear', { ...base, concepto: 'Pedido PED-PRI-2026-0999', origenTipo: 'pedido', origenId: pedidoId });
    const aMano = await datosDe(dueno, 'deuda_crear', { ...base, concepto: 'Trabajo suelto' });
    expect((await abonar(dueno, dePedido.id, 1_000)).movimiento.deudaPedidoId).toBe(pedidoId);
    expect((await abonar(dueno, aMano.id, 1_000)).movimiento.deudaPedidoId).toBeNull();
    const filas = (await listar(dueno, { agrupar: true })).items;
    expect(filaDe(filas, dePedido.id)[0].deudaPedidoId).toBe(pedidoId);
  });
});
