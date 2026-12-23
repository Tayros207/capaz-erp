import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ComprobanteDto, FacturaDto } from '@capaz/shared';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { ListaDelPeriodo } from './lista-del-periodo.tsx';

const fila = (c: Partial<FilaDeRegistro>): FilaDeRegistro => ({
  id: 'c1', fecha: '2026-11-10', periodo: '2026-11', tipo: '01', serie: 'F008', numero: '100', contactoId: null, contacto: 'Papelera Sur', documentoTipo: null, documentoNumero: null,
  baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 0, totalCentimos: 11_800, moneda: 'PEN', tipoCambioMilesimas: null, suma: true, anulado: false,
  fuente: 'comprobante', origenTipo: null, origenId: null, modifica: '', conRucDelComprador: null, proveedorEsNuevoRus: false, ...c,
});
const comprobante = (id: string) => ({ id, fechaEmision: '2026-11-10', moneda: 'PEN', baseCentimos: 0, igvCentimos: 0, noGravadoCentimos: 0, totalCentimos: 0, tipoCambioMilesimas: null }) as ComprobanteDto;
const factura = (id: string, extra: Partial<FacturaDto> = {}) => ({ id, ordenId: null, ordenCodigo: null, ...extra }) as FacturaDto;

type Entrada = { registro: FilaDeRegistro[]; comprobantes?: ComprobanteDto[]; facturas?: FacturaDto[]; repetidas?: string[]; puedeAnular?: boolean; puedeAnotar?: boolean; veCompras?: boolean };
const pintar = ({ registro, comprobantes = [], facturas = [], repetidas = [], puedeAnular = true, puedeAnotar = true, veCompras = true }: Entrada) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ListaDelPeriodo registro={registro} comprobantes={new Map(comprobantes.map((c) => [c.id, c]))} facturas={new Map(facturas.map((f) => [f.id, f]))} repetidas={new Set(repetidas)} mes="2026-11" puedeAnular={puedeAnular} puedeAnotar={puedeAnotar} veCompras={veCompras} alAnular={() => undefined} alAnotarFactura={() => undefined} />
    </MemoryRouter>,
  );

describe('ListaDelPeriodo', () => {
  it('sin nada en el registro lo dice', () => {
    expect(pintar({ registro: [] })).toContain('Todavía no hay nada anotado');
    expect(pintar({ registro: [fila({ anulado: true })] })).toContain('Todavía no hay nada anotado');
  });

  it('ofrece buscar solo cuando hay varias filas', () => {
    const filas = (n: number) => Array.from({ length: n }, (_, i) => fila({ id: `c${i}`, numero: String(i + 1) }));
    expect(pintar({ registro: filas(5) })).not.toContain('type="search"');
    expect(pintar({ registro: filas(6) })).toContain('type="search"');
  });

  it('un comprobante anotado se puede eliminar y no dice que viene de Compras', () => {
    const h = pintar({ registro: [fila({})], comprobantes: [comprobante('c1')] });
    expect(h).toContain('En el registro del mes');
    expect(h).toContain('F008-100');
    expect(h).toContain('Papelera Sur');
    expect(h).toContain('S/ 118.00');
    expect(h).toContain('Eliminar');
    expect(h).not.toContain('Viene de Compras');
  });

  it('sin permiso para anular no ofrece «Eliminar»', () => {
    expect(pintar({ registro: [fila({})], comprobantes: [comprobante('c1')], puedeAnular: false })).not.toContain('Eliminar');
  });

  it('una factura de Compras se ve como de solo lectura: insignia, sin «Eliminar» y con el enlace a su orden', () => {
    const h = pintar({ registro: [fila({ id: 'f1', fuente: 'compras' })], facturas: [factura('f1', { ordenId: 'o1', ordenCodigo: 'OC-2026-007' })] });
    expect(h).toContain('Viene de Compras');
    expect(h).not.toContain('Eliminar');
    expect(h).toContain('href="/m/compras/o1"');
    expect(h).toContain('Ver la orden OC-2026-007');
  });

  it('una factura de Compras sin orden lleva a la lista de facturas', () => {
    const h = pintar({ registro: [fila({ id: 'f1', fuente: 'compras' })], facturas: [factura('f1')] });
    expect(h).toContain('href="/m/compras/facturas"');
    expect(h).toContain('Ver en Compras');
  });

  it('sin acceso a Compras la fila se ve igual, pero sin mandar a una pantalla que no puede abrir', () => {
    const h = pintar({ registro: [fila({ id: 'f1', fuente: 'compras' })], facturas: [factura('f1')], veCompras: false });
    expect(h).toContain('Viene de Compras');
    expect(h).not.toContain('/m/compras');
    expect(h).not.toContain('Ver en Compras');
  });

  it('lo que está en otra moneda y no suma lo dice, con su importe en esa moneda', () => {
    const h = pintar({ registro: [fila({ id: 'f1', fuente: 'compras', moneda: 'USD', totalCentimos: 118_000, suma: false })], facturas: [factura('f1')] });
    expect(h).toContain('No suma: falta el tipo de cambio');
    expect(h).toContain('USD 1,180.00');
  });

  it('una factura de Compras en soles se puede declarar en otro mes; un comprobante anotado no', () => {
    const deCompras = pintar({ registro: [fila({ id: 'f1', fuente: 'compras' })], facturas: [factura('f1')] });
    expect(deCompras).toContain('Declarar en otro mes');
    expect(deCompras).not.toContain('Anotar con tipo de cambio');
    expect(pintar({ registro: [fila({})], comprobantes: [comprobante('c1')] })).not.toContain('Declarar en otro mes');
  });

  it('una factura en dólares sin tipo de cambio ofrece anotarla con su tipo de cambio', () => {
    const h = pintar({ registro: [fila({ id: 'f1', fuente: 'compras', moneda: 'USD', suma: false })], facturas: [factura('f1')] });
    expect(h).toContain('Anotar con tipo de cambio');
    expect(h).not.toContain('Declarar en otro mes');
  });

  it('sin permiso para anotar no hay botones, pero la factura se sigue viendo y se puede abrir en Compras', () => {
    const h = pintar({ registro: [fila({ id: 'f1', fuente: 'compras' })], facturas: [factura('f1')], puedeAnotar: false });
    expect(h).not.toContain('Declarar en otro mes');
    expect(h).toContain('Ver en Compras');
  });

  it('marca como «¿Repetida?» las filas que parecen la misma factura dos veces', () => {
    const h = pintar({ registro: [fila({ id: 'c1' }), fila({ id: 'c2', numero: '101' })], comprobantes: [comprobante('c1'), comprobante('c2')], repetidas: ['c1'] });
    expect(h.match(/¿Repetida\?/g)).toHaveLength(1);
  });

  it('lo emitido en un mes anterior y declarado en este lo dice con su fecha', () => {
    const h = pintar({ registro: [fila({ fecha: '2026-10-28' })], comprobantes: [comprobante('c1')] });
    expect(h).toContain('Emitido el 28/10/2026');
    expect(pintar({ registro: [fila({})], comprobantes: [comprobante('c1')] })).not.toContain('Emitido el');
  });

  it('cada fila trae lo que se anotó, plegado, con la descripción', () => {
    const c = { id: 'c1', fechaEmision: '2026-11-10', fechaVencimiento: null, moneda: 'PEN', baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 0, totalCentimos: 11_800, tipoCambioMilesimas: null, notas: '260 pliegos de papel bond', creadoEn: '2026-11-11T15:00:00.000Z' } as ComprobanteDto;
    const h = pintar({ registro: [fila({})], comprobantes: [c] });
    expect(h).toContain('<details');
    expect(h).not.toContain('<details open');
    expect(h).toContain('260 pliegos de papel bond');
    expect(h).toContain('S/ 100.00');
    expect(h).toContain('10/11/2026');
    expect(h).toContain('11/2026');
  });

  it('muestra las 15 más recientes y cuenta las demás', () => {
    const muchas = Array.from({ length: 18 }, (_, i) => fila({ id: `c${i}`, numero: String(i + 1) }));
    const h = pintar({ registro: muchas, comprobantes: muchas.map((f) => comprobante(f.id)) });
    expect(h).toContain('F008-18');
    expect(h).not.toContain('F008-1<');
    expect(h).toContain('Ver los 3 más');
  });
});
