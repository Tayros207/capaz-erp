import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { aprobar, crearEquipo, cuentaVerificada, deudaPorPagar, eventosDePagos, NUMERO_DE_CUENTA, programar, proveedorDe, ULTIMOS_4, type Equipo } from './pruebas-de-pagos.js';
import { codigoDe, confirmando, datosDe } from './pruebas-de-registro.js';

// Cuentas de destino de los proveedores (P1/P2): el número va cifrado, las listas solo muestran las últimas cuatro cifras,
// una cuenta nueva no sirve hasta que otra persona la verifica y nada de lo que identifica a la cuenta se puede cambiar.

let app: AppDePruebas;
let appPool: pg.Pool;
let ownerPool: pg.Pool;
let E: Equipo;
let proveedor: string;

const guardar = (s: Equipo['dueno'], extra: Record<string, unknown> = {}) =>
  confirmando(s, 'cuenta_proveedor_guardar', { proveedorId: proveedor, banco: 'bcp', tipoNumero: 'cuenta', numero: NUMERO_DE_CUENTA, titular: 'Papelera Lima SAC', ...extra }).then((r) => r.respuesta);
const verificar = (s: Equipo['dueno'], id: string) => confirmando(s, 'cuenta_proveedor_verificar', { id }).then((r) => r.respuesta);
const enBase = (sql: string, params: unknown[] = []) => comoEmpresa(ownerPool, E.empresa, async (c) => (await c.query(sql, params)).rows);
const cuentaEnBase = async (id: string) => (await enBase('select * from registro.cuentas_de_proveedor where id = $1', [id]))[0];
const pagoCon = async (cuentaId: string, monto = 10_000) => (await programar(E.dueno, { deudaId: (await deudaPorPagar(E.dueno, proveedor, monto)).id, cuentaDestinoId: cuentaId, confirmarDuplicado: true })).pago;

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  ownerPool = abrirPool('owner');
  E = await crearEquipo(app, 'Cuentas');
  proveedor = await proveedorDe(E.dueno, 'Papelera Lima');
});
afterAll(async () => {
  await app.cerrar();
  await Promise.all([appPool.end(), ownerPool.end()]);
});

describe('anotar y verificar una cuenta', () => {
  let cuenta: any;

  it('nace pendiente, con el número cifrado en la base y sin el número en ninguna respuesta', async () => {
    const pide = await E.dueno.herramienta('cuenta_proveedor_guardar', { proveedorId: proveedor, banco: 'bcp', tipoNumero: 'cuenta', numero: '194-1234567-0-123', titular: 'Papelera Lima SAC' });
    expect(pide.cuerpo.requiereConfirmacion.resumen).toContain(`BCP ···${ULTIMOS_4}`);
    expect(JSON.stringify(pide.cuerpo)).not.toContain(NUMERO_DE_CUENTA);
    const r = await guardar(E.dueno, { numero: '194-1234567-0-123' });
    expect(r.cuerpo.ok).toBe(true);
    cuenta = r.cuerpo.datos;
    expect(cuenta).toMatchObject({ estado: 'pendiente', banco: 'bcp', ultimos4: ULTIMOS_4, titular: 'Papelera Lima SAC', moneda: 'PEN', proveedorNombre: 'Papelera Lima', creadaPor: E.dueno.usuarioId, verificadaPor: null });
    expect(JSON.stringify(r.cuerpo)).not.toContain(NUMERO_DE_CUENTA);
    const f = await cuentaEnBase(cuenta.id);
    expect(f.numero_cifrado).toMatch(/^v\d+\./);
    expect(f.numero_cifrado).not.toContain(NUMERO_DE_CUENTA);
    expect(f.ultimos4).toBe(ULTIMOS_4);
    expect(JSON.stringify(f)).not.toContain(NUMERO_DE_CUENTA);
  });

  it('la misma cuenta del mismo proveedor no se anota dos veces, con otros espacios o guiones tampoco', async () => {
    const r = await guardar(E.beto, { numero: '1941234567012 3' });
    expect(r.estado).toBe(409);
    expect(codigoDe(r)).toBe('conflicto');
  });

  it('el número tiene que cuadrar con el banco y el tipo, y el contacto tiene que ser proveedor', async () => {
    for (const extra of [{ tipoNumero: 'cci', numero: '12345678901234' }, { banco: 'yape', tipoNumero: 'cuenta' }, { banco: 'yape', tipoNumero: 'celular', numero: '812345678' }, { numero: '12ab5678' }, { numero: '123' }]) {
      const r = await guardar(E.dueno, extra);
      expect(r.estado, JSON.stringify(extra)).toBe(400);
    }
    const cliente = (await datosDe(E.dueno, 'clientes_crear', { nombre: 'Solo cliente', tipo: 'cliente' })).id;
    expect(codigoDe(await guardar(E.dueno, { proveedorId: cliente }))).toBe('argumentos_invalidos');
  });

  it('quien la anotó no la verifica; otra persona sí, y queda un hecho de cada paso', async () => {
    const propia = await verificar(E.dueno, cuenta.id);
    expect(propia.estado).toBe(403);
    expect(codigoDe(propia)).toBe('sin_permiso');
    expect((await cuentaEnBase(cuenta.id)).estado).toBe('pendiente');
    const r = await verificar(E.beto, cuenta.id);
    expect(r.cuerpo.datos.cuenta).toMatchObject({ estado: 'verificada', verificadaPor: E.beto.usuarioId });
    expect(r.cuerpo.datos.reemplazadaId).toBeNull();
    const hechos = await eventosDePagos(appPool, E.empresa, `cuenta_id = $1`, [cuenta.id]);
    expect(hechos.map((h) => [h.accion, h.estado_nuevo, h.usuario_id])).toEqual([
      ['cuenta_creada', 'pendiente', E.dueno.usuarioId],
      ['cuenta_verificada', 'verificada', E.beto.usuarioId],
    ]);
    expect(JSON.stringify(hechos)).not.toContain(NUMERO_DE_CUENTA);
    expect(codigoDe(await verificar(E.carla, cuenta.id))).toBe('conflicto');
  });

  it('las listas muestran banco, últimas cuatro y titular, nunca el número, y el lector las ve', async () => {
    const lista = await datosDe(E.lector, 'cuentas_proveedor_listar', { proveedorId: proveedor });
    const suya = lista.items.find((c: any) => c.id === cuenta.id);
    expect(suya).toMatchObject({ banco: 'bcp', ultimos4: ULTIMOS_4, titular: 'Papelera Lima SAC', estado: 'verificada' });
    expect(JSON.stringify(lista)).not.toContain(NUMERO_DE_CUENTA);
    expect(Object.keys(suya)).not.toContain('numero');
    expect(Object.keys(suya)).not.toContain('numeroCifrado');
  });
});

describe('el número completo', () => {
  let id: string;
  beforeAll(async () => {
    const proveedor2 = await proveedorDe(E.dueno, 'Tintas del Sur');
    id = await cuentaVerificada(E.dueno, E.beto, proveedor2, { numero: '0011-0222-33-4455667788', titular: 'Tintas del Sur EIRL' });
  });

  it('quien paga lo ve por la pantalla y cada vez queda quién lo vio', async () => {
    const r = await datosDe(E.carla, 'cuenta_proveedor_ver_numero', { id });
    expect(r).toMatchObject({ id, numero: '0011022233' + '4455667788', banco: 'bcp', titular: 'Tintas del Sur EIRL' });
    await datosDe(E.beto, 'cuenta_proveedor_ver_numero', { id });
    const vistos = await eventosDePagos(appPool, E.empresa, `cuenta_id = $1 and accion = 'numero_visto'`, [id]);
    expect(vistos.map((v) => v.usuario_id)).toEqual([E.carla.usuarioId, E.beto.usuarioId]);
    expect(JSON.stringify(vistos)).not.toContain('4455667788');
  });

  it('el nivel de lectura no lo ve ni deja rastro de haberlo intentado como visto', async () => {
    const antes = (await eventosDePagos(appPool, E.empresa, `cuenta_id = $1`, [id])).length;
    const r = await E.lector.herramienta('cuenta_proveedor_ver_numero', { id });
    expect(r.cuerpo.ok).toBe(false);
    expect(JSON.stringify(r.cuerpo)).not.toContain('4455667788');
    expect((await eventosDePagos(appPool, E.empresa, `cuenta_id = $1`, [id])).length).toBe(antes);
  });

  it('una cuenta que no existe responde que no existe', async () => {
    expect(codigoDe(await E.carla.herramienta('cuenta_proveedor_ver_numero', { id: crypto.randomUUID() }))).toBe('no_encontrado');
  });
});

describe('una cuenta pendiente no sirve para pagar', () => {
  it('se puede elegir al programar pero no se aprueba hasta que otra persona la verifica', async () => {
    const hecha = (await guardar(E.dueno, { numero: '55566677788899', banco: 'interbank' })).cuerpo.datos;
    const pago = await pagoCon(hecha.id);
    expect(pago.cuentaDestino).toMatchObject({ estado: 'pendiente', ultimos4: '8899' });
    const sin = await aprobar(E.beto, [pago.id]);
    expect(sin.pagos).toEqual([]);
    expect(sin.omitidos[0]!.mensaje).toContain('no está verificada');
    await verificar(E.carla, hecha.id);
    expect((await aprobar(E.beto, [pago.id])).pagos[0]!.estado).toBe('aprobado');
  });

  it('un pago sin cuenta tampoco se aprueba', async () => {
    const pago = (await programar(E.dueno, { deudaId: (await deudaPorPagar(E.dueno, proveedor, 7_000)).id, confirmarDuplicado: true })).pago;
    expect((await aprobar(E.beto, [pago.id])).omitidos[0]!.mensaje).toContain('cuenta de destino');
  });

  it('la cuenta de otro proveedor o de otra moneda no se asigna', async () => {
    const otro = await proveedorDe(E.dueno, 'Otro proveedor');
    const ajena = await cuentaVerificada(E.dueno, E.beto, otro, { numero: '99988877766655', banco: 'bbva' });
    const deuda = await deudaPorPagar(E.dueno, proveedor, 6_000);
    const r = await E.dueno.herramienta('pago_programar', { deudaId: deuda.id, cuentaDestinoId: ajena });
    expect(codigoDe(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toContain('otro proveedor');
    const dolares = await cuentaVerificada(E.dueno, E.beto, proveedor, { numero: '44455566677788', banco: 'scotiabank', moneda: 'USD' });
    const enSoles = await E.dueno.herramienta('pago_programar', { deudaId: deuda.id, cuentaDestinoId: dolares });
    expect(codigoDe(enSoles)).toBe('conflicto');
    expect(enSoles.cuerpo.error.mensaje).toContain('USD');
  });
});

describe('cambiar y dejar de usar una cuenta', () => {
  it('al verificar la cuenta nueva, la que reemplaza pasa a inactiva y sus pagos sin aprobar piden otra cuenta', async () => {
    const p = await proveedorDe(E.dueno, 'Cambia de banco');
    const vieja = await cuentaVerificada(E.dueno, E.beto, p, { numero: '10020030040050', banco: 'nacion' });
    const pago = (await programar(E.dueno, { deudaId: (await deudaPorPagar(E.dueno, p, 9_000)).id, cuentaDestinoId: vieja })).pago;
    const nueva = (await guardar(E.dueno, { proveedorId: p, numero: '70080090010020', banco: 'bbva', reemplazaAId: vieja })).cuerpo.datos;
    expect((await cuentaEnBase(vieja)).estado).toBe('verificada');
    const r = await verificar(E.carla, nueva.id);
    expect(r.cuerpo.datos.reemplazadaId).toBe(vieja);
    const filaVieja = await cuentaEnBase(vieja);
    expect(filaVieja).toMatchObject({ estado: 'inactiva', motivo_inactivacion: expect.stringContaining('Reemplazada') });
    const sin = await aprobar(E.beto, [pago.id]);
    expect(sin.omitidos[0]!.mensaje).toContain('inactiva');
    const editado = await datosDe(E.dueno, 'pago_editar', { id: pago.id, cuentaDestinoId: nueva.id });
    expect(editado.cuentaDestino).toMatchObject({ id: nueva.id, estado: 'verificada' });
    expect((await aprobar(E.beto, [pago.id])).pagos[0]!.estado).toBe('aprobado');
    const hechos = await eventosDePagos(appPool, E.empresa, `cuenta_id = $1`, [vieja]);
    expect(hechos.map((h) => h.accion)).toEqual(['cuenta_creada', 'cuenta_verificada', 'cuenta_desactivada']);
  });

  it('no se reemplaza una cuenta de otro proveedor ni una que no existe', async () => {
    const p = await proveedorDe(E.dueno, 'Tercero');
    const cuentaDeOtro = await cuentaVerificada(E.dueno, E.beto, p, { numero: '31231231231231', banco: 'bcp' });
    expect(codigoDe(await guardar(E.dueno, { numero: '77788899900011', reemplazaAId: cuentaDeOtro }))).toBe('conflicto');
    expect(codigoDe(await guardar(E.dueno, { numero: '77788899900011', reemplazaAId: crypto.randomUUID() }))).toBe('no_encontrado');
  });

  it('desactivar avisa de los pagos sin pagar que la usan, y una inactiva no se asigna ni se vuelve a desactivar', async () => {
    const p = await proveedorDe(E.dueno, 'Cierra su cuenta');
    const id = await cuentaVerificada(E.dueno, E.beto, p, { numero: '65432165432165', banco: 'bcp' });
    await programar(E.dueno, { deudaId: (await deudaPorPagar(E.dueno, p, 8_000)).id, cuentaDestinoId: id });
    const r = await E.carla.herramienta('cuenta_proveedor_desactivar', { id, motivo: 'El proveedor cerró la cuenta' });
    expect(r.cuerpo.datos).toMatchObject({ estado: 'inactiva', motivoInactivacion: 'El proveedor cerró la cuenta' });
    expect(r.cuerpo.avisos.map((a: any) => a.codigo)).toEqual(['pagos_con_cuenta_inactiva']);
    expect(codigoDe(await E.carla.herramienta('cuenta_proveedor_desactivar', { id, motivo: 'otra vez' }))).toBe('conflicto');
    const deuda = await deudaPorPagar(E.dueno, p, 4_000);
    expect(codigoDe(await E.dueno.herramienta('pago_programar', { deudaId: deuda.id, cuentaDestinoId: id }))).toBe('conflicto');
    expect((await datosDe(E.lector, 'cuentas_proveedor_listar', { proveedorId: p })).items.some((c: any) => c.id === id)).toBe(false);
    expect((await datosDe(E.lector, 'cuentas_proveedor_listar', { proveedorId: p, incluirInactivas: true })).items.some((c: any) => c.id === id)).toBe(true);
  });

  it('el nivel de lectura no anota, verifica ni desactiva cuentas', async () => {
    const id = (await guardar(E.dueno, { numero: '24681357902468' })).cuerpo.datos.id;
    expect(codigoDe(await E.lector.herramienta('cuenta_proveedor_guardar', { proveedorId: proveedor, banco: 'bcp', tipoNumero: 'cuenta', numero: '13579246801357', titular: 'X' }))).toBe('modulo_solo_lectura');
    expect(codigoDe(await E.lector.herramienta('cuenta_proveedor_verificar', { id }))).toBe('modulo_solo_lectura');
    expect(codigoDe(await E.lector.herramienta('cuenta_proveedor_desactivar', { id, motivo: 'x' }))).toBe('modulo_solo_lectura');
  });
});

describe('la base no deja cambiar lo que identifica a la cuenta', () => {
  let id: string;
  beforeAll(async () => {
    const p = await proveedorDe(E.dueno, 'Intocable');
    id = await cuentaVerificada(E.dueno, E.beto, p, { numero: '86420864208642', banco: 'bcp' });
  });
  const cambiar = (pool: pg.Pool, set: string) => comoEmpresa(pool, E.empresa, (c) => c.query(`update registro.cuentas_de_proveedor set ${set} where id = $1`, [id]));

  it('ni el número, ni el banco, ni el titular, ni el proveedor, ni la moneda, ni quién la creó, con ningún rol', async () => {
    for (const pool of [appPool, ownerPool]) {
      for (const set of ["numero_cifrado = 'v1.a.b.c'", "banco = 'bbva'", "titular = 'Otro'", "ultimos4 = '0000'", "moneda = 'USD'", "tipo_numero = 'cci'", `creada_por = 'otra'`, `proveedor_id = '${crypto.randomUUID()}'`]) {
        await expect(cambiar(pool, set), set).rejects.toThrow();
      }
    }
  });

  it('una cuenta no se borra ni se devuelve a pendiente, y una inactiva no se reactiva', async () => {
    await expect(comoEmpresa(appPool, E.empresa, (c) => c.query('delete from registro.cuentas_de_proveedor where id = $1', [id]))).rejects.toThrow();
    await expect(cambiar(appPool, "estado = 'pendiente'")).rejects.toThrow();
    await datosDe(E.beto, 'cuenta_proveedor_desactivar', { id, motivo: 'Prueba' });
    await expect(cambiar(appPool, "estado = 'verificada'")).rejects.toThrow();
    expect((await cuentaEnBase(id)).estado).toBe('inactiva');
  });

  it('con el modo de un solo usuario, quien anotó la cuenta también puede verificarla', async () => {
    const solo = await crearEquipo(app, 'Cuentas un solo usuario');
    const prov = await proveedorDe(solo.dueno, 'Papelera Lima');
    await confirmando(solo.dueno, 'pagos_config_cambiar', { unSoloUsuario: true, confirmaModoDeUnSoloUsuario: true, motivo: 'Solo yo' });
    const hecha = (await confirmando(solo.dueno, 'cuenta_proveedor_guardar', { proveedorId: prov, banco: 'bcp', tipoNumero: 'cuenta', numero: NUMERO_DE_CUENTA, titular: 'Papelera' })).respuesta;
    const r = await confirmando(solo.dueno, 'cuenta_proveedor_verificar', { id: hecha.cuerpo.datos.id });
    expect(r.respuesta.cuerpo.datos.cuenta.estado).toBe('verificada');
  });
});
