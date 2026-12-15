import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool } from '../../../pruebas/base-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { aprobar, crearEquipo, cuentaVerificada, deudaPorPagar, eventosDePagos, programar, proveedorDe, type Equipo } from './pruebas-de-pagos.js';
import { codigoDe, confirmando, datosDe } from './pruebas-de-registro.js';

// La configuración de los pagos y sus topes (P2): los máximos por pago y por día se cumplen SIEMPRE, también en el modo de un solo usuario.

let app: AppDePruebas;
let appPool: pg.Pool;

type Mundo = { E: Equipo; proveedor: string; cuenta: string };
const montar = async (nombre: string): Promise<Mundo> => {
  const E = await crearEquipo(app, nombre);
  const proveedor = await proveedorDe(E.dueno, 'Papelera Lima');
  return { E, proveedor, cuenta: await cuentaVerificada(E.dueno, E.beto, proveedor) };
};
const pagoDe = async (m: Mundo, monto: number, quien = m.E.dueno) => {
  const deuda = await deudaPorPagar(quien, m.proveedor, monto);
  return (await programar(quien, { deudaId: deuda.id, cuentaDestinoId: m.cuenta, confirmarDuplicado: true })).pago;
};
const cambiar = (s: Equipo['dueno'], args: Record<string, unknown>) => confirmando(s, 'pagos_config_cambiar', { motivo: 'Prueba', ...args }).then((r) => r.respuesta);

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('ver y cambiar la configuración', () => {
  let m: Mundo;
  beforeAll(async () => {
    m = await montar('Config A');
  });

  it('sin tocar nada rigen los valores iniciales y cualquiera con acceso al módulo los ve', async () => {
    const c = await datosDe(m.E.lector, 'pagos_config_ver', {});
    expect(c.unSoloUsuario).toBe(false);
    expect(c.monedas).toEqual([
      { moneda: 'PEN', maxPorPagoCentimos: 100_000, maxPorDiaCentimos: 300_000, segundaAprobacionDesdeCentimos: 50_000 },
      { moneda: 'USD', maxPorPagoCentimos: 100_000, maxPorDiaCentimos: 300_000, segundaAprobacionDesdeCentimos: 50_000 },
    ]);
  });

  it('subir un límite pide confirmación y motivo, y deja el antes y el después en el historial', async () => {
    const args = { moneda: 'PEN', maxPorPagoCentimos: 200_000, maxPorDiaCentimos: 500_000, motivo: 'Compramos papel en volumen' };
    const pide = await m.E.dueno.herramienta('pagos_config_cambiar', args);
    expect(pide.cuerpo.requiereConfirmacion.resumen).toContain('Compramos papel en volumen');
    expect((await datosDe(m.E.lector, 'pagos_config_ver', {})).monedas[0].maxPorPagoCentimos).toBe(100_000);
    const hecho = (await confirmando(m.E.dueno, 'pagos_config_cambiar', args)).respuesta;
    expect(hecho.cuerpo.datos.monedas[0]).toMatchObject({ moneda: 'PEN', maxPorPagoCentimos: 200_000, maxPorDiaCentimos: 500_000 });
    expect(hecho.cuerpo.datos.monedas[1]).toMatchObject({ moneda: 'USD', maxPorPagoCentimos: 100_000 });
    expect(hecho.cuerpo.datos.actualizadoPor).toBe(m.E.dueno.usuarioId);
    const [ev] = (await eventosDePagos(appPool, m.E.empresa, `accion = 'config_cambiada'`)).slice(-1);
    expect(ev).toMatchObject({ entidad: 'config', motivo: 'Compramos papel en volumen', usuario_id: m.E.dueno.usuarioId });
    expect(ev!.datos.cambios).toEqual({ 'PEN.maxPorPagoCentimos': [100_000, 200_000], 'PEN.maxPorDiaCentimos': [300_000, 500_000] });
  });

  it('las reglas de los límites y de los argumentos se rechazan sin cambiar nada', async () => {
    const mal: Array<[Record<string, unknown>, number]> = [
      [{ maxPorPagoCentimos: 100 }, 400], // sin moneda
      [{ moneda: 'PEN', maxPorPagoCentimos: 900_000 }, 400], // por pago mayor que por día (500 000)
      [{ moneda: 'PEN', segundaAprobacionDesdeCentimos: 0 }, 400], // un límite en cero no vale
      [{ moneda: 'PEN', maxPorPagoCentimos: 200_000 }, 409], // ya estaba así
      [{ unSoloUsuario: true }, 400], // sin la confirmación explícita
    ];
    for (const [args, estado] of mal) {
      const r = await m.E.dueno.herramienta('pagos_config_cambiar', { motivo: 'x', ...args });
      const final = r.cuerpo?.requiereConfirmacion ? (await confirmando(m.E.dueno, 'pagos_config_cambiar', { motivo: 'x', ...args })).respuesta : r;
      expect(final.estado, JSON.stringify(args)).toBe(estado);
    }
    expect((await m.E.dueno.herramienta('pagos_config_cambiar', { moneda: 'PEN', maxPorPagoCentimos: 150_000 })).estado).toBe(400); // sin motivo
    expect((await datosDe(m.E.lector, 'pagos_config_ver', {})).unSoloUsuario).toBe(false);
  });

  it('quien solo lee no cambia la configuración', async () => {
    const r = await m.E.lector.herramienta('pagos_config_cambiar', { moneda: 'PEN', maxPorPagoCentimos: 150_000, motivo: 'x' });
    expect(codigoDe(r)).toBe('modulo_solo_lectura');
  });
});

describe('los topes se cumplen siempre', () => {
  it('un pago por encima del máximo por pago avisa al programar y no se aprueba, ni con dos personas', async () => {
    const m = await montar('Topes A');
    const deuda = await deudaPorPagar(m.E.dueno, m.proveedor, 150_000);
    const r = await m.E.dueno.herramienta('pago_programar', { deudaId: deuda.id, cuentaDestinoId: m.cuenta });
    expect(r.cuerpo.ok).toBe(true);
    expect(r.cuerpo.avisos.map((a: any) => a.codigo)).toEqual(['supera_el_maximo_por_pago']);
    const id = r.cuerpo.datos.pago.id;
    for (const s of [m.E.beto, m.E.carla]) {
      const a = await aprobar(s, [id]);
      expect(a.pagos).toEqual([]);
      expect(a.omitidos[0]!.mensaje).toContain('máximo por pago');
    }
    expect((await datosDe(m.E.beto, 'pago_ver', { id })).pago).toMatchObject({ estado: 'pendiente', aprobadores: [] });
  });

  it('el máximo por día corta lo aprobado de más y deja pasar lo que cabe', async () => {
    const m = await montar('Topes B');
    await cambiar(m.E.dueno, { moneda: 'PEN', maxPorDiaCentimos: 100_000, segundaAprobacionDesdeCentimos: 100_000 });
    const [a, b, c] = [await pagoDe(m, 60_000), await pagoDe(m, 60_000), await pagoDe(m, 40_000)];
    expect((await aprobar(m.E.beto, [a!.id])).pagos[0]!.estado).toBe('aprobado');
    const segundo = await aprobar(m.E.beto, [b!.id]);
    expect(segundo.pagos).toEqual([]);
    expect(segundo.omitidos[0]!.mensaje).toContain('máximo por día');
    expect((await aprobar(m.E.carla, [c!.id])).pagos[0]!.estado).toBe('aprobado');
    expect((await aprobar(m.E.carla, [b!.id])).omitidos).toHaveLength(1);
    // Al anular uno de los aprobados, el cupo del día se libera.
    await datosDe(m.E.dueno, 'pago_anular', { id: a!.id, motivo: 'Ya no va' });
    expect((await aprobar(m.E.carla, [b!.id])).pagos[0]!.estado).toBe('aprobado');
  });

  it('el máximo por día cuenta al completarse la segunda aprobación, no la primera', async () => {
    const m = await montar('Topes C');
    await cambiar(m.E.dueno, { moneda: 'PEN', maxPorDiaCentimos: 100_000 });
    const [a, b] = [await pagoDe(m, 70_000), await pagoDe(m, 70_000)];
    expect((await aprobar(m.E.beto, [a!.id])).pagos[0]!.estado).toBe('pendiente');
    expect((await aprobar(m.E.beto, [b!.id])).pagos[0]!.estado).toBe('pendiente');
    expect((await aprobar(m.E.carla, [a!.id])).pagos[0]!.estado).toBe('aprobado');
    const tope = await aprobar(m.E.carla, [b!.id]);
    expect(tope.pagos).toEqual([]);
    expect(tope.omitidos[0]!.mensaje).toContain('máximo por día');
  });
});

describe('el modo de un solo usuario', () => {
  let m: Mundo;
  beforeAll(async () => {
    m = await montar('Un solo usuario');
  });

  it('antes de activarlo, quien programa no aprueba su pago', async () => {
    const p = await pagoDe(m, 20_000);
    expect((await aprobar(m.E.dueno, [p.id])).pagos).toEqual([]);
  });

  it('se activa con motivo y confirmación explícita, y queda en el historial', async () => {
    const r = await cambiar(m.E.dueno, { unSoloUsuario: true, confirmaModoDeUnSoloUsuario: true, motivo: 'Solo yo administro' });
    expect(r.cuerpo.datos.unSoloUsuario).toBe(true);
    const [ev] = (await eventosDePagos(appPool, m.E.empresa, `accion = 'config_cambiada'`)).slice(-1);
    expect(ev!.datos.cambios).toEqual({ unSoloUsuario: [false, true] });
    expect(ev!.motivo).toBe('Solo yo administro');
  });

  it('quien programó aprueba su propio pago y no hace falta segunda aprobación', async () => {
    const p = await pagoDe(m, 90_000);
    expect(p.aprobacionesNecesarias).toBe(1);
    const r = await aprobar(m.E.dueno, [p.id]);
    expect(r.pagos[0]).toMatchObject({ estado: 'aprobado', aprobadores: [m.E.dueno.usuarioId] });
    const hechos = await eventosDePagos(appPool, m.E.empresa, 'pago_id = $1', [p.id]);
    expect(hechos.map((h) => h.accion)).toEqual(['programado', 'aprobado']);
    expect(hechos[1]!.datos.unSoloUsuario).toBe(true);
  });

  it('el máximo por pago y el máximo por día siguen valiendo', async () => {
    const grande = await pagoDe(m, 120_000);
    expect((await aprobar(m.E.dueno, [grande.id])).omitidos[0]!.mensaje).toContain('máximo por pago');
    // Ya hay S/ 900 aprobados hoy; con otros 100 000 + 100 000 el día (3 000) se llena.
    const [p1, p2, p3] = [await pagoDe(m, 100_000), await pagoDe(m, 100_000), await pagoDe(m, 100_000)];
    expect((await aprobar(m.E.dueno, [p1!.id, p2!.id])).pagos).toHaveLength(2);
    const ultimo = await aprobar(m.E.dueno, [p3!.id]);
    expect(ultimo.pagos).toEqual([]);
    expect(ultimo.omitidos[0]!.mensaje).toContain('máximo por día');
  });

  it('al desactivarlo vuelve la regla de que quien programa no aprueba', async () => {
    await cambiar(m.E.dueno, { unSoloUsuario: false, confirmaModoDeUnSoloUsuario: true, motivo: 'Entró otra persona' });
    const p = await pagoDe(m, 10_000);
    expect((await aprobar(m.E.dueno, [p.id])).pagos).toEqual([]);
    expect((await aprobar(m.E.beto, [p.id])).pagos[0]!.estado).toBe('aprobado');
  });
});
