import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { abrirSesion, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool } from '../../../pruebas/base-de-pruebas.js';
import { codigoDe, confirmando, datosDe, eventosDe } from './pruebas-de-registro.js';

// «Anular todo» por HTTP real: una deuda y sus pagos se anulan juntos, o no cambia nada.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion;
let vendedor: Sesion; // completo, alcance «propios»
let A: string;
let contacto: string;

const nuevaDeuda = (sesion: Sesion, tipo = 'por_cobrar') => datosDe(sesion, 'deuda_crear', { tipo, contactoId: contacto, concepto: 'Cajas para torta', totalCentimos: 10_000 });
const abonar = async (sesion: Sesion, id: string, montoCentimos: number) => (await datosDe(sesion, 'deuda_abonar', { id, montoCentimos })).movimiento;
const ver = (id: string) => datosDe(dueno, 'deuda_ver', { id });
const saldoDeCaja = async () => (await datosDe(dueno, 'cuentas_listar')).items.find((c: any) => c.nombre === 'Caja').saldoCentimos as number;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, vendedor] = await Promise.all(['Dueña', 'Vendedora'].map((n) => abrirSesion(app, n)));
  A = await crearEmpresa(dueno, 'Anular todo');
  await agregarMiembro(app, A, vendedor, { modulo: 'registro', nivel: 'completo', alcance: 'propios' });
  contacto = (await datosDe(dueno, 'clientes_crear', { nombre: 'Central Coffee' })).id;
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('deuda_anular_con_pagos', () => {
  it('pide confirmación con lo que se mueve y, confirmada, anula los pagos y la deuda de una vez', async () => {
    const d = await nuevaDeuda(dueno);
    const antes = await saldoDeCaja().catch(() => 0);
    const uno = await abonar(dueno, d.id, 6_000);
    const dos = await abonar(dueno, d.id, 4_000);

    const sinConfirmar = await dueno.herramienta('deuda_anular_con_pagos', { id: d.id, motivo: 'Se anotó dos veces' });
    expect(sinConfirmar.cuerpo.requiereConfirmacion.resumen).toBe(
      `Anularás la deuda por cobrar ${d.codigo} de S/ 100.00 junto con sus 2 pagos (S/ 100.00). Ese dinero se descontará de: Caja S/ 100.00. No se puede deshacer: los pagos quedan en la Papelera, pero ya no se pueden restaurar.`,
    );
    expect(await ver(d.id)).toMatchObject({ estado: 'pagada', abonadoCentimos: 10_000 });

    const { respuesta } = await confirmando(dueno, 'deuda_anular_con_pagos', { id: d.id, motivo: 'Se anotó dos veces' });
    expect(respuesta.cuerpo.datos).toMatchObject({ estado: 'anulada', abonadoCentimos: 0, motivoAnulacion: 'Se anotó dos veces' });
    expect((await ver(d.id)).abonos.map((m: any) => [m.estado, m.motivoAnulacion])).toEqual([['anulado', 'Se anotó dos veces'], ['anulado', 'Se anotó dos veces']]);
    expect(await saldoDeCaja()).toBe(antes);
    const anulados = (await eventosDe(appPool, A, 'movimiento.anulado')).map((e) => e.carga.id);
    expect(anulados).toEqual(expect.arrayContaining([uno.id, dos.id]));
    expect((await eventosDe(appPool, A, 'deuda.anulada')).map((e) => e.carga.id)).toContain(d.id);

    // Ya no hay vuelta: ni se anula de nuevo ni se restaura un pago de una deuda anulada.
    expect(codigoDe(await dueno.herramienta('deuda_anular_con_pagos', { id: d.id, motivo: 'otra vez' }))).toBe('conflicto');
    expect(codigoDe((await confirmando(dueno, 'movimiento_restaurar', { id: uno.id })).respuesta)).toBe('conflicto');
  });

  it('una por pagar sin pagos se anula; con pagos, el resumen dice que el dinero vuelve', async () => {
    const sola = await nuevaDeuda(dueno, 'por_pagar');
    const r = await confirmando(dueno, 'deuda_anular_con_pagos', { id: sola.id, motivo: 'Error' });
    expect(r.resumen).toContain('No tiene pagos');
    expect(r.respuesta.cuerpo.datos.estado).toBe('anulada');

    const conPago = await nuevaDeuda(dueno, 'por_pagar');
    await abonar(dueno, conPago.id, 2_500);
    const pide = await dueno.herramienta('deuda_anular_con_pagos', { id: conPago.id, motivo: 'Error' });
    expect(pide.cuerpo.requiereConfirmacion.resumen).toContain('junto con su pago de S/ 25.00. Ese dinero volverá a: Caja S/ 25.00.');
  });

  it('con alcance «propios» no se anulan pagos que registró otra persona, y no cambia nada', async () => {
    const d = await nuevaDeuda(vendedor);
    await abonar(vendedor, d.id, 3_000);
    await abonar(dueno, d.id, 2_000);
    expect(codigoDe(await vendedor.herramienta('deuda_anular_con_pagos', { id: d.id, motivo: 'Error' }))).toBe('sin_permiso');
    expect(await ver(d.id)).toMatchObject({ estado: 'parcial', abonadoCentimos: 5_000 });
  });
});
