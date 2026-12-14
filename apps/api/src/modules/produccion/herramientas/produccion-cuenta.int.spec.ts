import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Relevo } from '../../../core/eventos/relevo.js';
import { abrirSesion, activarModulo, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { codigoDe, confirmando, datosDe } from '../../registro/herramientas/pruebas-de-registro.js';

// La orden y su cuenta en Finanzas por HTTP real: la orden ve lo que se cobró, corregirla pone al día la cuenta y no se
// certifica como cancelado lo que todavía no cuadra.

let app: AppDePruebas;
let relevo: Relevo;
let dueno: Sesion;
let cliente: string;
let futuro = Date.now() + 3_600_000;

async function drenar() {
  futuro += 600_000;
  for (let i = 0; i < 400; i++) if ((await relevo.procesarLote(new Date(futuro))).reservados === 0) return;
  throw new Error('El relevo no terminó de drenar.');
}

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  relevo = app.obtener(Relevo);
  dueno = await abrirSesion(app, 'Dueña');
  const empresa = await crearEmpresa(dueno, 'Taller con cuentas');
  await activarModulo(empresa, 'produccion');
  cliente = (await datosDe(dueno, 'clientes_crear', { nombre: 'Cristina Neira' })).id;
});
afterAll(async () => {
  await app.cerrar();
});

/** `millares` millares de volantes a S/ 240.00 cada uno. */
const volantes = (millares = 1) => ({ descripcion: 'Millar de volantes', cantidadMilesimas: millares * 1_000_000, precioUnitarioMilesimas: 240 });
const propuestasDe = async (ordenId: string) =>
  ((await datosDe(dueno, 'borradores_listar', { modulo: 'registro', limite: 100 })).items as any[]).filter((b) => String(b.origenRef).startsWith(`produccion:${ordenId}`) && b.estado === 'pendiente');
const aprobar = async (ordenId: string, herramienta: string) => {
  const b = (await propuestasDe(ordenId)).find((x) => x.herramienta === herramienta);
  expect(b, `falta la propuesta ${herramienta}`).toBeDefined();
  return datosDe(dueno, 'borrador_aprobar', { id: b.id });
};
const ver = (id: string) => datosDe(dueno, 'produccion_orden_ver', { id });
const cuentaDe = async (id: string) => (await datosDe(dueno, 'deudas_listar', { tipo: 'por_cobrar', estado: 'todas', origenTipo: 'produccion', origenId: id })).items[0];
const editar = async (id: string, cambios: Record<string, unknown>) => {
  await datosDe(dueno, 'produccion_orden_editar', { id, ...cambios });
  await drenar();
};

async function ordenNueva(adelantoCentimos: number): Promise<string> {
  const o = await datosDe(dueno, 'produccion_orden_crear', { clienteId: cliente, lineas: [volantes()], adelantoCentimos });
  await drenar();
  return o.id;
}
/** Una orden de S/ 240.00 con su cuenta ya aprobada. */
async function ordenConCuenta(adelantoCentimos: number): Promise<string> {
  const id = await ordenNueva(adelantoCentimos);
  await aprobar(id, adelantoCentimos > 0 ? 'deuda_crear_con_adelanto' : 'deuda_crear');
  return id;
}

describe('la orden ve lo que se cobra en Finanzas', () => {
  it('sin cuenta vale lo anotado; con cuenta manda lo cobrado, también si el cobro se anula', async () => {
    const id = await ordenNueva(10_000);
    expect(await ver(id)).toMatchObject({ cobradoCentimos: null, saldoCentimos: 14_000, estadoDePago: 'con_adelanto' });
    await aprobar(id, 'deuda_crear_con_adelanto');
    const { movimiento } = await datosDe(dueno, 'deuda_abonar', { id: (await cuentaDe(id)).id, montoCentimos: 14_000 });

    expect(await ver(id)).toMatchObject({ adelantoCentimos: 10_000, cobradoCentimos: 24_000, saldoCentimos: 0, estadoDePago: 'pagado' });
    const lista = (await datosDe(dueno, 'produccion_ordenes_listar', { estado: 'todas' })).items as any[];
    expect(lista.find((o) => o.id === id)).toMatchObject({ cobradoCentimos: 24_000, saldoCentimos: 0 });
    expect(codigoDe(await dueno.herramienta('produccion_orden_cobrar', { id }))).toBe('conflicto');

    await confirmando(dueno, 'movimiento_anular', { id: movimiento.id, motivo: 'Yape rechazado' });
    expect(await ver(id)).toMatchObject({ cobradoCentimos: 10_000, saldoCentimos: 14_000, estadoDePago: 'con_adelanto' });
  });

  it('anular una orden cobrada en Finanzas exige decir qué pasa con ese dinero', async () => {
    const id = await ordenConCuenta(0);
    await datosDe(dueno, 'deuda_abonar', { id: (await cuentaDe(id)).id, montoCentimos: 6_000 });
    expect(codigoDe(await dueno.herramienta('produccion_orden_anular', { id, motivo: 'Canceló' }))).toBe('argumentos_invalidos');
    expect(await datosDe(dueno, 'produccion_orden_anular', { id, motivo: 'Canceló', destinoAdelanto: 'retenido' })).toMatchObject({ totalCentimos: 6_000, saldoCentimos: 0 });
  });
});

describe('corregir la orden y su constancia', () => {
  it('corregida y sin ajustar la cuenta no se certifica; ajustada y cobrada, sí', async () => {
    const id = await ordenConCuenta(24_000);
    const deudaId = (await cuentaDe(id)).id;
    await datosDe(dueno, 'constancia_emitir', { deudaId });
    await editar(id, { lineas: [volantes(2)] });
    expect(await ver(id)).toMatchObject({ totalCentimos: 48_000, cobradoCentimos: 24_000, saldoCentimos: 24_000, estadoDePago: 'con_adelanto' });

    for (const extra of [{}, { reemitir: true }]) {
      const r = await dueno.herramienta('constancia_emitir', { deudaId, ...extra });
      expect(codigoDe(r)).toBe('conflicto');
      expect(r.cuerpo.error.mensaje).toContain('La orden dice S/ 480.00 y su cuenta en Finanzas S/ 240.00');
    }
    expect((await datosDe(dueno, 'constancias_listar', { deudaId })).descuadre).toContain('La orden dice S/ 480.00');
    expect((await dueno.herramienta('produccion_orden_cobrar', { id })).cuerpo.error.mensaje).toContain('aprueba primero el ajuste');

    await aprobar(id, 'deuda_ajustar');
    const despues = await datosDe(dueno, 'constancias_listar', { deudaId });
    expect(despues).toMatchObject({ descuadre: null, items: [{ estado: 'anulada' }] });
    await datosDe(dueno, 'deuda_abonar', { id: deudaId, montoCentimos: 24_000 });
    expect((await datosDe(dueno, 'constancia_emitir', { deudaId })).constancia).toMatchObject({ totalCentimos: 48_000, trabajo: { totalCentimos: 48_000 } });
    expect(await ver(id)).toMatchObject({ saldoCentimos: 0, estadoDePago: 'pagado' });
  });

  it('si la orden vuelve a lo que dice la cuenta, el ajuste propuesto se retira', async () => {
    const id = await ordenConCuenta(24_000);
    await editar(id, { lineas: [volantes(2)] });
    expect((await propuestasDe(id)).map((b) => b.herramienta)).toEqual(['deuda_ajustar']);
    await editar(id, { lineas: [volantes(1)] });
    expect(await propuestasDe(id)).toEqual([]);
    expect((await datosDe(dueno, 'constancia_emitir', { deudaId: (await cuentaDe(id)).id })).constancia.totalCentimos).toBe(24_000);
  });

  it('una rebaja acordada en Finanzas sigue valiendo: la orden queda pagada y se certifica', async () => {
    const id = await ordenConCuenta(10_000);
    const deudaId = (await cuentaDe(id)).id;
    await datosDe(dueno, 'deuda_ajustar', { id: deudaId, nuevoTotalCentimos: 20_000, motivoCodigo: 'precio_acordado' });
    await datosDe(dueno, 'deuda_abonar', { id: deudaId, montoCentimos: 10_000 });
    expect(await ver(id)).toMatchObject({ cobradoCentimos: 20_000, saldoCentimos: 0, estadoDePago: 'pagado' });
    expect((await datosDe(dueno, 'constancia_emitir', { deudaId })).constancia.totalCentimos).toBe(20_000);
    expect((await datosDe(dueno, 'constancias_listar', { deudaId })).descuadre).toBeNull();
  });
});

describe('corregir antes y después de tener cuenta', () => {
  it('la propuesta pendiente se pone al día, también cuando pasa a llevar adelanto', async () => {
    const id = await ordenNueva(0);
    await editar(id, { lineas: [volantes(2)] });
    expect(await propuestasDe(id)).toMatchObject([{ herramienta: 'deuda_crear', args: { totalCentimos: 48_000 } }]);
    await editar(id, { adelantoCentimos: 5_000 });
    expect(await propuestasDe(id)).toMatchObject([{ herramienta: 'deuda_crear_con_adelanto', args: { totalCentimos: 48_000, adelantoCentimos: 5_000 } }]);
    await aprobar(id, 'deuda_crear_con_adelanto');
    expect(await ver(id)).toMatchObject({ cobradoCentimos: 5_000, saldoCentimos: 43_000 });
  });

  it('subir el adelanto propone cobrar la diferencia; bajarlo solo avisa', async () => {
    const id = await ordenConCuenta(10_000);
    await editar(id, { adelantoCentimos: 15_000 });
    expect(await propuestasDe(id)).toMatchObject([{ herramienta: 'deuda_abonar', args: { montoCentimos: 5_000 } }]);
    await aprobar(id, 'deuda_abonar');
    expect(await ver(id)).toMatchObject({ cobradoCentimos: 15_000, saldoCentimos: 9_000 });
    await editar(id, { adelantoCentimos: 12_000 });
    const [aviso] = await propuestasDe(id);
    expect(aviso).toMatchObject({ herramienta: 'deuda_editar', args: { notas: expect.stringContaining('bajó de S/ 150.00 a S/ 120.00') } });
  });
});
