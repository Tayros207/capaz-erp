import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ComprobanteDto, MovimientoDeInsumoDto, PagoDeCompraDto } from '@capaz/shared';
import { VistaDeLaCompra, type PropsDeVista } from './ficha-de-la-compra.tsx';
import { estadoDeLaCompra } from './logica-de-la-compra.ts';

const comprobante = { id: 'c1', primeroId: 'c1', totalCentimos: 11_800, moneda: 'PEN', tipoCambioMilesimas: null } as ComprobanteDto;
const entrada = { id: 'k1', articuloId: 'a1', nombre: 'Papel bond A4', cantidadMilesimas: 10_000, unidad: 'paquete', costoUnitarioMilesimas: 11_800 } as MovimientoDeInsumoDto;
const egreso: PagoDeCompraDto = { clase: 'egreso', id: 'm1', codigo: 'MOV-2026-000001', fecha: '2026-12-10', montoCentimos: 11_800, pagadoCentimos: 11_800, saldoCentimos: 0, venceEn: null };
const deuda: PagoDeCompraDto = { ...egreso, clase: 'deuda', id: 'd1', codigo: 'CXP-2026-0001', pagadoCentimos: 0, saldoCentimos: 11_800, venceEn: '2027-01-10' };

function pintar(entradas: MovimientoDeInsumoDto[], pago: PagoDeCompraDto | null, extra: Partial<PropsDeVista> & { inventario?: 'si' | 'sin_acceso' | 'no_aplica' } = {}) {
  const { inventario = 'si', ...resto } = extra;
  const estado = estadoDeLaCompra({ entradas, inventario, pago });
  return renderToStaticMarkup(<MemoryRouter><VistaDeLaCompra comprobante={comprobante} estado={estado} entradas={entradas} pago={pago} puedeDarEntrada puedePagar alAbrir={() => undefined} {...resto} /></MemoryRouter>);
}

describe('VistaDeLaCompra', () => {
  it('completa: muestra qué entró, su costo y con qué se pagó, y no ofrece repetirlo', () => {
    const h = pintar([entrada], egreso);
    for (const t of ['En el almacén', 'Papel bond A4: 10 paquete a S/ 11.800 c/u', 'Pagada', 'MOV-2026-000001', '/m/registro/movimientos/m1']) expect(h, t).toContain(t);
    expect(h).not.toContain('Dar entrada');
    expect(h).not.toContain('Anotar el pago');
  });

  it('sin almacén: ofrece dar entrada, salvo a quien no puede', () => {
    expect(pintar([], egreso)).toContain('Dar entrada');
    expect(pintar([], egreso, { puedeDarEntrada: false })).not.toContain('Dar entrada');
    expect(pintar([], egreso, { inventario: 'sin_acceso' })).toContain('No tienes acceso a Inventario');
    expect(pintar([], egreso, { inventario: 'no_aplica' })).not.toContain('almacén');
  });

  it('con el pago pendiente: dice cuánto falta y cuándo vence; sin pago, ofrece anotarlo', () => {
    const h = pintar([entrada], deuda);
    for (const t of ['Por pagar', 'Falta pagar S/ 118.00, vence el 10/01/2027', '/m/registro/deudas/d1']) expect(h, t).toContain(t);
    expect(h).not.toContain('Anotar el pago');
    expect(pintar([entrada], null)).toContain('Anotar el pago');
    expect(pintar([entrada], null, { puedePagar: false })).not.toContain('Anotar el pago');
  });
});
