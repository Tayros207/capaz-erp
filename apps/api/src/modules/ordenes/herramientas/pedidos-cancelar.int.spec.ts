import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Relevo } from '../../../core/eventos/relevo.js';
import { abrirSesion, activarModulo, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { confirmarCritica, crearBorrador, crearCliente, datos } from './pruebas-de-pedidos.js';

// Cancelar un pedido que ya tenía pagos o un cobro propuesto, de punta a punta por HTTP real: Pedidos cancela, el relevo entrega el
// evento y Finanzas PROPONE. Cada propuesta se aprueba aquí en la bandeja: ninguna debe fallar.

let app: AppDePruebas;
let relevo: Relevo;
let dueno: Sesion;
let cliente: string;

/** Entrega los eventos pendientes (incluidos los que otro intento dejó para más tarde). */
async function drenar(): Promise<void> {
  const futuro = Date.now() + 3_600_000;
  for (let i = 0; i < 400; i++) if ((await relevo.procesarLote(new Date(futuro))).reservados === 0) return;
  throw new Error('El relevo no terminó de drenar.');
}

const pendientesDe = async (pedidoId: string) =>
  (datos(await dueno.herramienta('borradores_listar', { estado: 'pendiente', modulo: 'registro', limite: 100 })).items as any[]).filter((b) => b.origenRef === `pedido:${pedidoId}`);

/** Un pedido confirmado de S/ 118.00, ya con sus propuestas entregadas. */
async function confirmado() {
  const p = await crearBorrador(dueno, cliente);
  datos(await dueno.herramienta('pedido_confirmar', { id: p.id }));
  await drenar();
  return p.id as string;
}

const deudaDe = async (pedidoId: string) =>
  (datos(await dueno.herramienta('deudas_listar', { tipo: 'por_cobrar', estado: 'todas', origenTipo: 'pedido', origenId: pedidoId, limite: 10 })).items as any[])[0];

/** Confirmado y con S/ 40.00 de adelanto sobre S/ 118.00 (o pagado del todo). */
async function conPago(montoCentimos = 4_000) {
  const id = await confirmado();
  const total = { tipo: 'por_cobrar', contactoId: cliente, concepto: 'Pedido de prueba', totalCentimos: 11_800, origenTipo: 'pedido', origenId: id };
  const deuda = datos(await dueno.herramienta('deuda_crear', total));
  datos(await dueno.herramienta('deuda_abonar', { id: deuda.id, montoCentimos }));
  await drenar();
  return { id, deudaId: deuda.id as string };
}

async function cancelar(id: string, destinoAdelanto?: 'devuelto' | 'retenido') {
  const r = datos(await confirmarCritica(dueno, 'pedido_cancelar', { id, motivo: 'El cliente desistió', ...(destinoAdelanto && { destinoAdelanto }) }));
  await drenar();
  return r;
}

const aprobar = async (borradorId: string) => datos(await dueno.herramienta('borrador_aprobar', { id: borradorId }));

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  relevo = app.obtener(Relevo);
  dueno = await abrirSesion(app, 'Dueña de la cancelación');
  const empresa = await crearEmpresa(dueno, 'Empresa que cancela');
  await Promise.all(['ordenes', 'registro'].map((m) => activarModulo(empresa, m)));
  cliente = await crearCliente(dueno, 'Panadería El Sol');
  datos(await dueno.herramienta('registro_iniciar', {}));
});
afterAll(async () => {
  await app.cerrar();
});

describe('cancelar un pedido con el cobro todavía propuesto', () => {
  it('retira la propuesta: no se puede crear después la deuda de un pedido cancelado', { timeout: 120_000 }, async () => {
    const id = await confirmado();
    expect((await pendientesDe(id)).map((b) => b.herramienta)).toEqual(['deuda_crear']);
    await cancelar(id);
    expect(await pendientesDe(id)).toEqual([]);
    expect(await deudaDe(id)).toBeUndefined();
  });
});

describe('cancelar un pedido con adelanto', () => {
  it('retenido: una sola propuesta que cierra la deuda en lo pagado, sin mover dinero', { timeout: 120_000 }, async () => {
    const { id, deudaId } = await conPago();
    await cancelar(id, 'retenido');
    const propuestas = await pendientesDe(id);
    expect(propuestas.map((b) => [b.herramienta, b.prioridad])).toEqual([['deuda_ajustar', 'alta']]);
    expect((await aprobar(propuestas[0].id)).borrador.estado).toBe('aprobado');
    expect(datos(await dueno.herramienta('deuda_ver', { id: deudaId }))).toMatchObject({ estado: 'pagada', totalCentimos: 4_000, abonadoCentimos: 4_000, saldoCentimos: 0 });
  });

  it.each([['primero la salida'], ['primero el cierre']])('devuelto: anota la salida y cierra la deuda, aprobando %s', { timeout: 120_000 }, async (orden) => {
    const { id, deudaId } = await conPago();
    await cancelar(id, 'devuelto');
    const propuestas = await pendientesDe(id);
    expect(propuestas.map((b) => b.herramienta).sort((x: string, y: string) => x.localeCompare(y))).toEqual(['deuda_ajustar', 'movimiento_registrar']);
    const salida = propuestas.find((b) => b.herramienta === 'movimiento_registrar')!;
    const cierre = propuestas.find((b) => b.herramienta === 'deuda_ajustar')!;
    const enOrden = orden === 'primero la salida' ? [salida, cierre] : [cierre, salida];
    const [a, b] = [await aprobar(enOrden[0].id), await aprobar(enOrden[1].id)];
    const movimiento = (orden === 'primero la salida' ? a : b).resultado;
    expect(movimiento).toMatchObject({ tipo: 'egreso', montoCentimos: 4_000, contactoId: cliente, estado: 'activo' });
    expect(datos(await dueno.herramienta('deuda_ver', { id: deudaId }))).toMatchObject({ estado: 'pagada', totalCentimos: 4_000, saldoCentimos: 0 });
  });

  it('pagado del todo y devuelto: solo hay que anotar la salida', { timeout: 120_000 }, async () => {
    const { id } = await conPago(11_800);
    await cancelar(id, 'devuelto');
    expect((await pendientesDe(id)).map((b) => b.herramienta)).toEqual(['movimiento_registrar']);
  });

  it('sin decir qué pasó con el dinero: no se adivina, queda el aviso en la deuda', { timeout: 120_000 }, async () => {
    const { id, deudaId } = await conPago();
    await cancelar(id);
    const propuestas = await pendientesDe(id);
    expect(propuestas.map((b) => b.herramienta)).toEqual(['deuda_editar']);
    await aprobar(propuestas[0].id);
    const deuda = datos(await dueno.herramienta('deuda_ver', { id: deudaId }));
    expect(deuda).toMatchObject({ estado: 'parcial', totalCentimos: 11_800, saldoCentimos: 7_800 });
    expect(deuda.notas).toContain('falta decidir si se devuelve o se retiene');
  });

  it('el resumen que se confirma dice qué pasa con el dinero', async () => {
    const id = await confirmado();
    const r = await dueno.herramienta('pedido_cancelar', { id, motivo: 'Prueba', destinoAdelanto: 'retenido' });
    expect(r.cuerpo.requiereConfirmacion.resumen).toContain('se queda');
  });
});
