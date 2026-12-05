import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { GrupoDeDeudaDto, MovimientoDeListadoDto } from '@capaz/shared';
import { columnaDePapelera, columnasPorTrabajo, COLUMNAS_PAGO_POR_PAGO } from './columnas-de-movimientos.tsx';

const fila = (extra: Partial<MovimientoDeListadoDto> = {}) =>
  ({
    id: 'm1', codigo: 'MOV-2026-000012', tipo: 'ingreso', fecha: '2026-03-04', montoCentimos: 10_000, cuentaNombre: 'Caja', categoriaNombre: 'Cobros', contactoNombre: 'Imprenta Lima',
    medioDePago: 'efectivo', descripcion: 'Abono de CXC-2026-0007', deudaId: 'd1', deudaPedidoId: null, deudaCodigo: 'CXC-2026-0007', deudaConcepto: 'Banner 3x2 con ojales', transferenciaId: null,
    reemplazadoPor: null, lineas: [], estado: 'activo', grupo: null, ...extra,
  }) as MovimientoDeListadoDto;
const grupo: GrupoDeDeudaDto = { tipo: 'por_cobrar', pagos: 2, sumaCentimos: 40_000, pagosEnTotal: 3, cuentas: ['BCP Soles', 'Caja'], medios: ['efectivo', 'yape'], totalCentimos: 100_000, saldoCentimos: 40_000 };

const celda = (columnas: ReturnType<typeof columnasPorTrabajo>, id: string, m: MovimientoDeListadoDto) => renderToStaticMarkup(<>{columnas.find((c) => c.id === id)!.celda(m)}</>);
/** Solo el texto, sin etiquetas (los códigos y los montos van en sus propios `span` para no partirse). */
const texto = (html: string) => html.replace(/<[^>]+>/g, '');

describe('columnas de Movimientos', () => {
  it('«Pago por pago»: el abono dice quién, de qué deuda, la fecha con su código y la cuenta con el medio', () => {
    const m = fila();
    expect(texto(celda(COLUMNAS_PAGO_POR_PAGO, 'detalle', m))).toContain('Abono · Banner 3x2 con ojales · CXC-2026-0007');
    expect(celda(COLUMNAS_PAGO_POR_PAGO, 'detalle', m)).toContain('<span class="whitespace-nowrap">CXC-2026-0007</span>');
    expect(celda(COLUMNAS_PAGO_POR_PAGO, 'fecha', m)).toContain('MOV-2026-000012');
    expect(celda(COLUMNAS_PAGO_POR_PAGO, 'cuenta', m)).toContain('Efectivo');
    expect(COLUMNAS_PAGO_POR_PAGO.map((c) => c.id)).toEqual(['fecha', 'detalle', 'categoria', 'cuenta', 'monto']);
  });

  it('un egreso con productos dice en la fila qué fue', () => {
    const lineas = [{ id: 'l1', orden: 0, productoId: null, descripcion: 'Placas offset', unidad: 'und', cantidadMilesimas: 4000, precioUnitarioMilesimas: 150_000, subtotalCentimos: 60_000 }];
    const detalle = celda(COLUMNAS_PAGO_POR_PAGO, 'detalle', fila({ tipo: 'egreso', deudaId: null, deudaCodigo: null, deudaConcepto: null, descripcion: null, lineas, creadoEn: '2026-03-04T15:30:00.000Z' }));
    expect(texto(detalle)).toContain('Placas offset · 4 und × S/ 150.00');
    expect(texto(detalle)).toContain('Anotado el 04/03/2026');
  });

  it('el botón de la papelera sale en las filas vigentes y no en las anuladas', () => {
    const columnas = [columnaDePapelera(() => undefined)];
    expect(celda(columnas, 'quitar', fila())).toContain('aria-label="Mover a la papelera MOV-2026-000012"');
    expect(celda(columnas, 'quitar', fila({ estado: 'anulado' }))).toBe('');
  });

  it('«Por trabajo»: la fila de una deuda junta sus pagos, sin botones en la celda principal', () => {
    const columnas = columnasPorTrabajo({ puedeAbonar: true, ir: () => undefined });
    const m = fila({ grupo });
    const detalle = celda(columnas, 'detalle', m);
    expect(detalle).toContain('Imprenta Lima');
    expect(detalle).toContain('2 pagos · 3 en total');
    expect(texto(detalle)).toContain('Banner 3x2 con ojales · CXC-2026-0007');
    expect(detalle).not.toMatch(/<(button|a)\b/);
    expect(celda(columnas, 'fecha', m)).toContain('último pago');
    expect(celda(columnas, 'cuenta', m)).toContain('BCP Soles y Caja');
    expect(celda(columnas, 'cuenta', m)).toContain('Efectivo y Yape');
    expect(celda(columnas, 'monto', m)).toContain('+ S/ 400.00');
    const avance = celda(columnas, 'avance', m);
    expect(texto(avance)).toContain('Pagado S/ 600.00 de S/ 1,000.00');
    expect(avance).toContain('Falta S/ 400.00');
    expect(avance).toContain('>Cobrar</button>');
  });

  it('sin permiso de abonar, pagada o sin ver la deuda no hay botón; las filas sueltas se ven como siempre', () => {
    const sinPermiso = columnasPorTrabajo({ puedeAbonar: false, ir: () => undefined });
    expect(celda(sinPermiso, 'avance', fila({ grupo }))).not.toContain('<button');
    const columnas = columnasPorTrabajo({ puedeAbonar: true, ir: () => undefined });
    expect(celda(columnas, 'avance', fila({ grupo: { ...grupo, saldoCentimos: 0 } }))).toContain('Pagado completo');
    expect(celda(columnas, 'avance', fila({ grupo: { ...grupo, saldoCentimos: 0 } }))).not.toContain('<button');
    expect(celda(columnas, 'avance', fila({ grupo: { ...grupo, tipo: 'por_pagar' } }))).toContain('>Pagar</button>');
    expect(celda(columnas, 'avance', fila({ grupo: { ...grupo, totalCentimos: null, saldoCentimos: null } }))).toBe('<span class="text-texto-suave">—</span>');
    const suelta = fila({ deudaId: null, deudaCodigo: null, deudaConcepto: null, descripcion: 'Tinta', contactoNombre: null });
    expect(celda(columnas, 'detalle', suelta)).toContain('Tinta');
    expect(celda(columnas, 'fecha', suelta)).toContain('MOV-2026-000012');
  });
});
