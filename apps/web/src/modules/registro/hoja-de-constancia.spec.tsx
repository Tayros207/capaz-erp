import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ConstanciaDto } from '@capaz/shared';
import { HojaDeConstancia } from './hoja-de-constancia.tsx';

const constancia: ConstanciaDto = {
  id: '1', codigo: 'CC-2026-0001', deudaId: 'd', deudaCodigo: 'CXC-2026-0007', clienteNombre: 'Imprenta Sol', clienteDocumento: 'RUC 20601234567', concepto: 'Volantes',
  totalOriginalCentimos: 120_000, totalCentimos: 120_000, aFavorCentimos: 0,
  pagos: [{ codigo: 'MOV-2026-000101', fecha: '2026-12-01', medio: 'yape', montoCentimos: 50_000 }, { codigo: 'MOV-2026-000117', fecha: '2026-12-10', medio: 'efectivo', montoCentimos: 70_000 }],
  ajustes: [], trabajo: null, estado: 'vigente', emitidaEn: '2026-12-10T15:00:00.000Z', emitidaPorNombre: 'Ana', anuladaEn: null, motivoAnulacion: null,
};
const pintar = (extra: Partial<ConstanciaDto> = {}) => renderToStaticMarkup(<HojaDeConstancia c={{ ...constancia, ...extra }} datos={{ razonSocial: 'Gráfica Andina SAC', ruc: '20123456789' }} />);

describe('HojaDeConstancia', () => {
  it('la vigente lleva número, cliente, cada pago, saldo cero, monto en letras, aviso y firma', () => {
    const h = pintar();
    for (const texto of ['Constancia de cancelación CC-2026-0001', 'Gráfica Andina SAC', 'ha cancelado en su totalidad', 'RUC 20601234567', 'MOV-2026-000101', 'MOV-2026-000117', 'Yape', 'Saldo pendiente', 'S/ 1,200.00', 'MIL DOSCIENTOS', 'no es comprobante de pago electrónico', 'Firma y sello']) {
      expect(h, texto).toContain(texto);
    }
    expect(h).not.toContain('ANULADA');
    expect(h).not.toContain('Cambios del total acordado');
  });

  it('con el trabajo, lo describe línea por línea antes de los pagos', () => {
    const linea = { descripcion: 'Tarjetas con hot stamping', unidad: 'millar', cantidadMilesimas: 1_000, precioUnitarioMilesimas: 1_200_000, importeCentimos: 120_000, material: 'couché 350 g', medida: '9 x 5 cm', colores: null, acabado: null };
    const h = pintar({ trabajo: { lineas: [linea], subtotalCentimos: 120_000, igvCentimos: 0, igvPorcentaje: 0, totalCentimos: 120_000 } });
    for (const texto of ['Detalle del trabajo', 'Tarjetas con hot stamping', 'Material: couché 350 g · Medida: 9 x 5 cm', 'P. unitario', 'Importe', 'Pagos recibidos']) expect(h, texto).toContain(texto);
    expect(h.indexOf('Tarjetas con hot stamping')).toBeLessThan(h.indexOf('MOV-2026-000101'));
    expect(pintar()).not.toContain('Detalle del trabajo');
  });

  it('la anulada lo grita, dice por qué y no lleva saldo ni firma', () => {
    const h = pintar({ estado: 'anulada', anuladaEn: '2026-12-12T12:00:00.000Z', motivoAnulacion: 'Se anuló un pago de la deuda' });
    expect(h).toContain('ANULADA');
    expect(h).toContain('No acredita ningún pago.');
    expect(h).not.toContain('Saldo pendiente');
    expect(h).not.toContain('Firma y sello');
    expect(h).not.toContain('ha cancelado en su totalidad');
  });
});
