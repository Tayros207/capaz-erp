import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { periodoQueContiene, sumarDias } from '../domain/periodo-de-pago.js';
import { auditoriaDe, codigo, confirmarCritica, crearColaborador, datos, eventosDe, hoyDe, mensaje } from './pruebas-de-personal.js';

// Pagos al personal por HTTP real, parte 3 (0056): pagar a varios, pagos sueltos, descuento sugerido por faltas, el
// comprobante pegado al pago, el resumen de un período y el aviso de «Mi día».

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion;
let miembro: Sesion; // member de A: completo, todos (no administra pagos)
let ajeno: Sesion;
let empresaA: string;
let rosa: { id: string };
let luis: { id: string };
let eva: { id: string };
let ana: { id: string }; // sin «cómo se le paga»
let hoy: string;
let semana: { desde: string; hasta: string };

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const h = (s: Sesion, nombre: string, args: Record<string, unknown> = {}) => s.herramienta(nombre, args);
const pantalla = async (s: Sesion = dueno) => datos(await h(s, 'pagos_personal_periodo'));
const filaDe = async (id: string) => (await pantalla()).filas.find((f: any) => f.colaboradorId === id);
const suelto = (colaboradorId: string, extra: Record<string, unknown> = {}) => h(dueno, 'pago_personal_preparar', { colaboradorId, desde: hoy, hasta: hoy, baseCentimos: 20_000, conceptos: [], tipo: 'suelto', nota: 'Bono por la campaña', ...extra });
const pagados = async () => (await eventosDe(appPool, empresaA, 'pago_personal.pagado')).length;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, miembro, ajeno] = await Promise.all(['Dueña', 'Miembro', 'Ajena'].map((n) => abrirSesion(app, n)));
  empresaA = await crearEmpresa(dueno, 'Empresa A de pagos a varios');
  const empresaB = await crearEmpresa(ajeno, 'Empresa B de pagos a varios');
  await Promise.all([activarModulo(empresaA, 'personal'), activarModulo(empresaB, 'personal')]);
  await agregarMiembro(app, empresaA, miembro, { modulo: 'personal', nivel: 'completo', alcance: 'todos' });
  rosa = await crearColaborador(dueno, 'Rosa Mamani Reservada', { documentoTipo: 'dni', documentoNumero: '45871236' });
  luis = await crearColaborador(dueno, 'Luis Quispe');
  eva = await crearColaborador(dueno, 'Eva Flores');
  ana = await crearColaborador(dueno, 'Ana Sin Acuerdo');
  datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: rosa.id, periodo: 'semanal', montoCentimos: 35_000, medioHabitual: 'yape', porFaltaCentimos: 5_000 }));
  datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: luis.id, periodo: 'semanal', montoCentimos: 40_000 }));
  datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: eva.id, periodo: 'semanal', montoCentimos: 30_000, medioHabitual: 'plin' }));
  hoy = await hoyDe(dueno);
  semana = periodoQueContiene('semanal', hoy);
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('quién entra', () => {
  it('un member con acceso completo no paga a varios, no ve el resumen ni los comprobantes, y su «Mi día» no avisa nada', async () => {
    for (const [nombre, args] of [
      ['pagos_personal_pagar_varios', { colaboradorIds: [rosa.id] }],
      ['pagos_personal_resumen', { desde: hoy, hasta: hoy }],
      ['pago_personal_comprobante_ver', { id: rosa.id }],
      ['pago_personal_comprobante_guardar', { id: rosa.id, archivo: { nombre: 'a.png', dataUrl: PNG } }],
    ] as const) {
      const r = await h(miembro, nombre, args);
      expect(codigo(r), nombre).toBe('sin_permiso');
      expect(mensaje(r), nombre).toMatch(/solo los ven el dueño y los administradores/);
    }
    expect(datos(await h(miembro, 'personal_pendientes', { fecha: semana.hasta }))).toMatchObject({ tarjetas: [], total: 0 });
  });
});

describe('descuento sugerido por faltas', () => {
  it('el acuerdo guarda cuánto se descuenta por falta; cero no vale', async () => {
    expect(datos(await h(dueno, 'acuerdo_pago_ver', { colaboradorId: rosa.id })).vigente).toMatchObject({ porFaltaCentimos: 5_000, medioHabitual: 'yape' });
    expect(datos(await h(dueno, 'acuerdo_pago_ver', { colaboradorId: luis.id })).vigente.porFaltaCentimos).toBeNull();
    expect(codigo(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: rosa.id, periodo: 'semanal', montoCentimos: 35_000, porFaltaCentimos: 0 }))).toBe('argumentos_invalidos');
  });

  it('con una falta en el período se sugiere, pero la propuesta no la trae aplicada; sin monto fijado no se sugiere', async () => {
    datos(await h(dueno, 'asistencia_marcar', { colaboradorId: rosa.id, estado: 'falta' }));
    datos(await h(dueno, 'asistencia_marcar', { colaboradorId: luis.id, estado: 'falta' }));
    const fRosa = await filaDe(rosa.id);
    expect(fRosa).toMatchObject({ faltaSugerida: { faltas: 1, montoCentimos: 5_000 }, asistencia: { faltas: 1 }, propuesta: { aPagarCentimos: 35_000, descuentos: [] } });
    expect((await filaDe(luis.id)).faltaSugerida).toBeNull();
    expect((await filaDe(ana.id)).faltaSugerida).toBeNull();
  });
});

describe('pago suelto', () => {
  let sueltoDeAna: any;

  it('pide su motivo y un solo día', async () => {
    expect(codigo(await suelto(ana.id, { nota: '  ' }))).toBe('argumentos_invalidos');
    expect(codigo(await suelto(ana.id, { desde: sumarDias(hoy, -1) }))).toBe('argumentos_invalidos');
  });

  it('se le puede dar a quien no tiene acuerdo, no choca con otros pagos y aparece aparte en la pantalla', async () => {
    sueltoDeAna = datos(await suelto(ana.id));
    expect(sueltoDeAna).toMatchObject({ tipo: 'suelto', estado: 'pendiente', codigo: null, aPagarCentimos: 20_000, nota: 'Bono por la campaña', periodoDesde: hoy, periodoHasta: hoy });
    // Otro suelto el mismo día y un suelto para quien tiene su período por pagar: ninguno se pisa.
    const otro = datos(await suelto(ana.id, { baseCentimos: 1_000, nota: 'Movilidad' }));
    const deRosa = datos(await suelto(rosa.id, { baseCentimos: 5_000 }));
    const p = await pantalla();
    expect(new Set(p.sueltosPorPagar.map((s: any) => s.id))).toEqual(new Set([sueltoDeAna.id, otro.id, deRosa.id]));
    expect(p.filas.find((f: any) => f.colaboradorId === ana.id)).toMatchObject({ situacion: 'sin_acuerdo', pago: null });
    expect(p.filas.find((f: any) => f.colaboradorId === rosa.id)).toMatchObject({ situacion: 'por_pagar', pago: null, propuesta: { aPagarCentimos: 35_000 } });
    for (const x of [otro, deRosa]) datos(await h(dueno, 'pago_personal_descartar', { id: x.id }));
  });

  it('se paga como cualquiera, con su código, y no cuenta como el período de la persona', async () => {
    const pagado = datos(await h(dueno, 'pago_personal_pagar', { id: sueltoDeAna.id, medioDePago: 'efectivo' }));
    expect(pagado).toMatchObject({ tipo: 'suelto', estado: 'pagado', pagadoEl: hoy });
    expect(pagado.codigo).toMatch(/^PP-\d{4}-\d{4}$/);
    expect((await pantalla()).sueltosPorPagar).toEqual([]);
    // Un suelto pagado a Rosa no la deja «al día» ni impide preparar su semana.
    const deRosa = datos(await suelto(rosa.id, { baseCentimos: 5_000 }));
    datos(await h(dueno, 'pago_personal_pagar', { id: deRosa.id }));
    expect(await filaDe(rosa.id)).toMatchObject({ situacion: 'por_pagar', periodo: semana });
    expect(datos(await h(dueno, 'pagos_personal_listar', { colaboradorId: ana.id })).items.map((i: any) => i.tipo)).toEqual(['suelto']);
  });
});

describe('pagar a varios', () => {
  let adelantoDeLuis: any;
  let preparadoDeRosa: any;

  it('mientras queden adelantos anteriores sin confirmar no se paga en bloque', async () => {
    adelantoDeLuis = datos(await h(dueno, 'adelanto_registrar', { colaboradorId: luis.id, montoCentimos: 10_000 }));
    await comoEmpresa(appPool, empresaA, (c) => c.query('update personal.adelantos set anterior_sin_confirmar = true where id = $1', [adelantoDeLuis.id]), { confirmar: true });
    const r = await h(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [luis.id] });
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/Adelantos anteriores.*hay 1 de antes de usar Pagos/);
    expect(await pagados()).toBe(2); // solo los dos sueltos de antes
    datos(await confirmarCritica(dueno, 'adelantos_anteriores_confirmar', { seDeben: [adelantoDeLuis.id] }));
  });

  it('rechaza toda la lista si una persona no tiene acuerdo, no existe o va repetida: no se paga a nadie', async () => {
    const sinAcuerdo = await h(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [eva.id, ana.id] });
    expect(mensaje(sinAcuerdo)).toMatch(/Ana Sin Acuerdo todavía no tiene «cómo se le paga»/);
    expect(codigo(await h(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [eva.id, eva.id] }))).toBe('argumentos_invalidos');
    expect(codigo(await h(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [] }))).toBe('argumentos_invalidos');
    expect(codigo(await h(ajeno, 'pagos_personal_pagar_varios', { colaboradorIds: [eva.id] }))).toBe('no_encontrado');
    expect(mensaje(await h(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [eva.id], fecha: sumarDias(hoy, 1) }))).toMatch(/no puede ser futura/);
    expect(await filaDe(eva.id)).toMatchObject({ situacion: 'por_pagar', pago: null });
  });

  it('es crítica: pide confirmación con el total y, hasta confirmar, no cambia nada', async () => {
    preparadoDeRosa = datos(await h(dueno, 'pago_personal_preparar', { colaboradorId: rosa.id, ...semana, baseCentimos: 35_000, conceptos: [{ clase: 'bono', montoCentimos: 2_000 }, { clase: 'falta', montoCentimos: 5_000 }] }));
    const pide = await h(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [rosa.id, luis.id] });
    // Rosa: su pago preparado (320); Luis: 400 menos su adelanto de 100.
    expect(pide.cuerpo.requiereConfirmacion.resumen).toMatch(/Marcarás como pagados 2 pago\(s\): S\/ 620\.00 en total/);
    expect(await pagados()).toBe(2);
    expect(await filaDe(luis.id)).toMatchObject({ situacion: 'por_pagar', pago: null });
  });

  it('paga a cada quien lo propuesto o lo ya preparado, por su medio habitual, con un evento por pago y sin nombres en la auditoría', async () => {
    const r = datos(await confirmarCritica(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [rosa.id, luis.id] }));
    expect(r.totalCentimos).toBe(62_000);
    expect(r.pagos).toHaveLength(2);
    const [deRosa, deLuis] = r.pagos;
    expect(deRosa).toMatchObject({ id: preparadoDeRosa.id, colaboradorId: rosa.id, estado: 'pagado', aPagarCentimos: 32_000, medioDePago: 'yape', pagadoEl: hoy, tipo: 'periodo' });
    expect(deLuis).toMatchObject({ colaboradorId: luis.id, estado: 'pagado', baseCentimos: 40_000, descuentosCentimos: 10_000, aPagarCentimos: 30_000, medioDePago: 'efectivo', periodoDesde: semana.desde, periodoHasta: semana.hasta });
    expect(deLuis.conceptos).toMatchObject([{ clase: 'adelanto', adelantoId: adelantoDeLuis.id, montoCentimos: 10_000, adelantoSaldoCentimos: 0 }]);
    expect(new Set([deRosa.codigo, deLuis.codigo]).size).toBe(2);
    const eventos = await eventosDe(appPool, empresaA, 'pago_personal.pagado');
    expect(eventos).toHaveLength(4);
    expect(eventos.slice(-2).map((e) => e.carga.montoCentimos).sort((a, b) => a - b)).toEqual([30_000, 32_000]);
    expect(JSON.stringify(eventos)).not.toContain(rosa.id);
    const p = await pantalla();
    expect(p.filas.filter((f: any) => [rosa.id, luis.id].includes(f.colaboradorId)).map((f: any) => f.situacion)).toEqual(['pagado', 'pagado']);
    const huella = (await auditoriaDe(appPool, empresaA)).filter((a) => a.herramienta === 'pagos_personal_pagar_varios' && a.resultado === 'ok');
    expect(huella).toHaveLength(1);
    expect(JSON.stringify(huella)).not.toMatch(/Rosa|Luis|62000|32000/);
  });

  it('quien ya está al día no se vuelve a pagar', async () => {
    const r = await h(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [eva.id, luis.id] });
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/Luis Quispe ya está al día/);
    expect(await filaDe(eva.id)).toMatchObject({ situacion: 'por_pagar', pago: null });
  });
});

describe('comprobante del pago', () => {
  let pago: any;

  it('solo se pega a un pago ya pagado, y el pago dice que lo tiene', async () => {
    const pendiente = datos(await suelto(eva.id));
    expect(mensaje(await h(dueno, 'pago_personal_comprobante_guardar', { id: pendiente.id, archivo: { nombre: 'a.png', dataUrl: PNG } }))).toMatch(/todavía no se pagó/);
    datos(await h(dueno, 'pago_personal_descartar', { id: pendiente.id }));
    pago = datos(await h(dueno, 'pagos_personal_listar', { colaboradorId: rosa.id })).items.find((i: any) => i.tipo === 'periodo');
    expect(pago.tieneComprobante).toBe(false);
    expect(datos(await h(dueno, 'pago_personal_comprobante_ver', { id: pago.id }))).toEqual({ archivo: null });
    expect(datos(await h(dueno, 'pago_personal_comprobante_guardar', { id: pago.id, archivo: { nombre: 'yape.png', dataUrl: PNG } }))).toMatchObject({ id: pago.id, tieneComprobante: true });
  });

  it('vale el último que se subió; solo PNG, JPEG, WebP o PDF; no va a la auditoría ni lo ve otra empresa', async () => {
    datos(await h(dueno, 'pago_personal_comprobante_guardar', { id: pago.id, archivo: { nombre: 'voucher.pdf', dataUrl: 'data:application/pdf;base64,JVBERi0x' } }));
    const visto = datos(await h(dueno, 'pago_personal_comprobante_ver', { id: pago.id })).archivo;
    expect(visto).toMatchObject({ nombre: 'voucher.pdf', dataUrl: 'data:application/pdf;base64,JVBERi0x' });
    expect(codigo(await h(dueno, 'pago_personal_comprobante_guardar', { id: pago.id, archivo: { nombre: 'x.svg', dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' } }))).toBe('argumentos_invalidos');
    expect(codigo(await h(ajeno, 'pago_personal_comprobante_ver', { id: pago.id }))).toBe('no_encontrado');
    expect(JSON.stringify(await auditoriaDe(appPool, empresaA))).not.toContain('JVBERi0x');
    // Solo inserción: ni por SQL se cambia o se borra un comprobante.
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query(`update personal.pago_comprobantes set archivo_nombre = 'otro.pdf'`), { confirmar: true })).rejects.toThrow();
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query('delete from personal.pago_comprobantes'), { confirmar: true })).rejects.toThrow();
  });
});

describe('resumen del período y aviso de «Mi día»', () => {
  it('suma lo pagado por fecha de pago, por persona y por medio, con los adelantos dados', async () => {
    const r = datos(await h(dueno, 'pagos_personal_resumen', { desde: hoy, hasta: hoy }));
    // Pagados hoy: suelto de Ana (200), suelto de Rosa (50), semana de Rosa (320) y semana de Luis (300).
    expect(r.pagos).toEqual({ cantidad: 4, baseCentimos: 100_000, extrasCentimos: 2_000, descuentosCentimos: 15_000, entregadoCentimos: 87_000 });
    expect(r.adelantos).toEqual({ cantidad: 1, totalCentimos: 10_000 });
    expect(r.devoluciones).toEqual({ cantidad: 0, totalCentimos: 0 });
    expect(r.salioCentimos).toBe(97_000);
    expect(r.completo).toBe(true);
    expect(r.porPersona.map((p: any) => [p.nombre, p.pagos, p.entregadoCentimos])).toEqual([['Ana Sin Acuerdo', 1, 20_000], ['Luis Quispe', 1, 30_000], ['Rosa Mamani Reservada', 2, 37_000]]);
    expect(r.porMedio).toEqual([{ medio: 'efectivo', centimos: 55_000 }, { medio: 'yape', centimos: 32_000 }]);
    expect(r.filas).toHaveLength(4);
    expect(r.filas.every((f: any) => f.estado === 'pagado' && f.pagadoEl === hoy)).toBe(true);
  });

  it('un rango sin pagos queda en cero; más de un año o al revés no vale; otra empresa no ve nada', async () => {
    const antes = sumarDias(hoy, -40);
    expect(datos(await h(dueno, 'pagos_personal_resumen', { desde: antes, hasta: sumarDias(hoy, -30) }))).toMatchObject({ pagos: { cantidad: 0 }, salioCentimos: 0, filas: [] });
    expect(codigo(await h(dueno, 'pagos_personal_resumen', { desde: hoy, hasta: antes }))).toBe('argumentos_invalidos');
    expect(codigo(await h(dueno, 'pagos_personal_resumen', { desde: sumarDias(hoy, -400), hasta: hoy }))).toBe('argumentos_invalidos');
    expect(datos(await h(ajeno, 'pagos_personal_resumen', { desde: hoy, hasta: hoy }))).toMatchObject({ pagos: { cantidad: 0 }, porPersona: [], filas: [] });
  });

  it('personal_pendientes avisa el día en que termina el período, con el total y sin nombres; «Mi día» lo recoge', async () => {
    // Solo Eva sigue por pagar (300).
    const elUltimoDia = datos(await h(dueno, 'personal_pendientes', { fecha: semana.hasta }));
    expect(elUltimoDia.tarjetas).toHaveLength(1);
    expect(elUltimoDia.tarjetas[0]).toMatchObject({ clave: 'personal:pagos', grupo: 'pago_personal', urgencia: 'hoy', montoCentimos: 30_000, entidad: { tipo: 'pagos_personal' }, detalle: '1 persona por pagar · S/ 300.00' });
    expect(JSON.stringify(elUltimoDia)).not.toContain('Eva');
    const pasado = datos(await h(dueno, 'personal_pendientes', { fecha: sumarDias(semana.hasta, 3) }));
    expect(pasado.tarjetas.map((t: any) => t.urgencia)).toEqual(['atrasado']);
    const miDia = datos(await h(dueno, 'mi_dia_ver', { fecha: semana.hasta }));
    expect(miDia.grupos.flatMap((g: any) => g.tarjetas).some((t: any) => t.clave === 'personal:pagos')).toBe(true);
    expect(datos(await h(ajeno, 'personal_pendientes', { fecha: semana.hasta })).tarjetas).toEqual([]);
  });
});
