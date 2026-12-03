import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { DeudaConAbonosDto, MovimientoDto } from '@capaz/shared';
import { HistoriaDeLaDeuda } from './historia-de-la-deuda.tsx';

const abono = (id: string, extra: Partial<MovimientoDto> = {}) =>
  ({ id, codigo: `MOV-2026-${id}`, fecha: '2026-03-02', montoCentimos: 10_000, estado: 'activo', medioDePago: 'efectivo', cuentaNombre: 'Caja', descripcion: null, motivoAnulacion: null, creadoEn: '2026-03-02T15:00:00.000Z', ...extra }) as MovimientoDto;

const deuda = (extra: Partial<DeudaConAbonosDto> = {}) =>
  ({
    id: 'd1', tipo: 'por_cobrar', concepto: 'Banner 3x2', fecha: '2026-03-01', estado: 'pendiente', totalCentimos: 50_000, saldoCentimos: 50_000,
    totalOriginalCentimos: 50_000, aFavorCentimos: 0, abonos: [], ajustes: [], ...extra,
  }) as DeudaConAbonosDto;

const pintar = (d: DeudaConAbonosDto) => renderToStaticMarkup(<MemoryRouter><HistoriaDeLaDeuda d={d} /></MemoryRouter>);

describe('HistoriaDeLaDeuda', () => {
  it('sin pagos: el inicio, «Todavía no hay pagos.» y lo que falta hoy', () => {
    const h = pintar(deuda());
    expect(h).toContain('aria-label="Historia"');
    expect(h).toContain('Se anotó la deuda');
    expect(h).toContain('Todavía no hay pagos.');
    expect(h).toContain('Hoy falta S/ 500.00');
    expect(h).not.toContain('Ver movimiento');
  });

  it('cada abono con «Queda», «Ver movimiento» y, por cobrar, «Imprimir recibo»; el anulado tachado y sin recibo', () => {
    const d = deuda({ saldoCentimos: 40_000, abonos: [abono('1'), abono('2', { estado: 'anulado', motivoAnulacion: 'Repetido', creadoEn: '2026-03-02T16:00:00.000Z' })] });
    const h = pintar(d);
    expect(h).toContain('Pagó');
    expect(h).toContain('Queda <span class="font-medium tabular-nums">S/ 400.00</span>');
    expect(h).toContain('href="/m/registro/movimientos/1"');
    expect(h).toContain('href="/m/registro/deudas/d1/abonos/1/recibo"');
    expect(h).toContain('Pago anulado (no cuenta)');
    expect(h).toContain('line-through');
    expect(h).toContain('href="/m/registro/movimientos/2"');
    expect(h).not.toContain('href="/m/registro/deudas/d1/abonos/2/recibo"');
    expect(h).not.toContain('Todavía no hay pagos.');
  });

  it('por pagar no ofrece recibo; pagada y con excedente lo dice al pie', () => {
    expect(pintar(deuda({ tipo: 'por_pagar', saldoCentimos: 40_000, abonos: [abono('3')] }))).not.toContain('Imprimir recibo');
    const pagada = pintar(deuda({ estado: 'pagada', saldoCentimos: 0, aFavorCentimos: 5_000, abonos: [abono('4', { montoCentimos: 50_000 })] }));
    expect(pagada).toContain('Pagada por completo');
    expect(pagada).toContain('A favor del cliente: S/ 50.00 (no se devuelve)');
    expect(pintar(deuda({ estado: 'anulada' }))).toContain('Deuda anulada');
  });
});
