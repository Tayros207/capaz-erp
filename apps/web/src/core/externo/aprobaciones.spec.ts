import { afterEach, describe, expect, it, vi } from 'vitest';
import { almacenDeConfirmacion, responderConfirmacion, type PedidoDeConfirmacion } from '../../shared/ui/confirmar.ts';
import { aprobarBorrador } from '../bandeja/api.ts';
import { aprobarCambio } from './aprobar-cambio.ts';

const PIDE = { ok: false, requiereConfirmacion: { resumen: 'Esto es lo que se enviará:\n{ }', token: 'tok', venceEn: '2026-12-02T10:00:00.000Z' } };
const LENTO = { ok: false, error: { codigo: 'sin_conexion', mensaje: 'Tardó. No se sabe si el cambio llegó a hacerse: revísalo.' } };
const NO_PUDO = { ok: false, error: { codigo: 'conflicto', mensaje: 'no' } };

/** Responde en orden y anota los cuerpos enviados. La persona acepta todo lo que se le pregunta. */
function preparar(...respuestas: object[]) {
  const cuerpos: { args: { id: string; confirmacion?: string } }[] = [];
  const pedidos: PedidoDeConfirmacion[] = [];
  vi.stubGlobal('fetch', async (_ruta: string, o: { body: string }) => {
    cuerpos.push(JSON.parse(o.body));
    return new Response(JSON.stringify(respuestas[Math.min(cuerpos.length, respuestas.length) - 1]), { status: 200 });
  });
  const soltar = almacenDeConfirmacion.suscribir(() => {
    const p = almacenDeConfirmacion.leer();
    if (!p) return;
    pedidos.push(p);
    queueMicrotask(() => responderConfirmacion(p, true));
  });
  return { cuerpos, pedidos, soltar };
}

afterEach(() => vi.unstubAllGlobals());

describe('aprobar una propuesta crítica', () => {
  it('la confirmación viaja dentro de los argumentos, que es donde el servidor la lee', async () => {
    const p = preparar(PIDE, NO_PUDO);
    await aprobarBorrador('b1', 'Algo');
    p.soltar();
    expect(p.cuerpos).toEqual([{ args: { id: 'b1' } }, { args: { id: 'b1', confirmacion: 'tok' } }]);
    expect(p.pedidos).toHaveLength(1);
  });

  it('un cambio externo se muestra tal cual y, una vez confirmado, no se reintenta solo', async () => {
    const p = preparar(PIDE, LENTO);
    const r = await aprobarCambio('b2');
    p.soltar();
    expect(p.pedidos[0]).toMatchObject({ formato: 'tecnico', mensaje: PIDE.requiereConfirmacion.resumen, textoConfirmar: 'Sí, enviar' });
    expect(p.cuerpos).toEqual([{ args: { id: 'b2' } }, { args: { id: 'b2', confirmacion: 'tok' } }]);
    expect(r).toMatchObject({ confirmado: true, respuesta: LENTO });
  });
});
