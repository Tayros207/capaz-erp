import { describe, expect, it } from 'vitest';
import { tarjetaDePagos, type FilaPorPagar } from './pendientes-de-pago.js';

const hoy = '2026-12-19';
const fila = (situacion: FilaPorPagar['situacion'], periodoHasta: string | null, porPagarCentimos = 35_000): FilaPorPagar => ({ situacion, periodoHasta, porPagarCentimos });

describe('tarjetaDePagos', () => {
  it('no molesta si nadie está atrasado y el período no termina hoy ni mañana', () => {
    expect(tarjetaDePagos([fila('por_pagar', '2026-12-31'), fila('pagado', '2026-12-13'), fila('sin_acuerdo', null)], hoy)).toBeNull();
    expect(tarjetaDePagos([], hoy)).toBeNull();
  });
  it('el período termina hoy: una sola tarjeta con cuántos y cuánto, sin nombres', () => {
    const t = tarjetaDePagos([fila('por_pagar', hoy), fila('por_pagar', hoy, 20_000), fila('por_pagar', '2026-12-31')], hoy)!;
    expect(t).toMatchObject({ clave: 'personal:pagos', grupo: 'pago_personal', urgencia: 'hoy', titulo: 'Toca pagar al personal', montoCentimos: 55_000, fecha: hoy, entidad: { tipo: 'pagos_personal', id: 'por-pagar' }, acciones: [], cliente: null });
    expect(t.detalle).toBe('2 personas por pagar · S/ 550.00');
  });
  it('termina mañana: urgencia de mañana', () => {
    expect(tarjetaDePagos([fila('por_pagar', '2026-12-20')], hoy)).toMatchObject({ urgencia: 'manana', detalle: '1 persona por pagar · S/ 350.00' });
  });
  it('con atrasados manda lo atrasado y la fecha es la más antigua', () => {
    const t = tarjetaDePagos([fila('atrasado', '2026-12-13'), fila('atrasado', '2026-12-06'), fila('por_pagar', hoy)], hoy)!;
    expect(t).toMatchObject({ urgencia: 'atrasado', fecha: '2026-12-06', montoCentimos: 105_000 });
    expect(t.detalle).toBe('3 personas por pagar · 2 con el pago atrasado');
  });
});
