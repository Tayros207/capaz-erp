import { describe, expect, it } from 'vitest';
import type { MovimientoDto } from '../contratos/registro.js';
import { alertasFiscales, type EntradaDeAlertas } from './alertas.js';
import { registroDeComprasDe, registroDeVentas } from './registros.js';
import { comprobanteDePrueba } from './pruebas-de-tributos.js';

const DICIEMBRE = { desde: '2026-12-01', hasta: '2026-12-31' };
const egreso = (montoCentimos: number) => ({ tipo: 'egreso', transferenciaId: null, montoCentimos }) as MovimientoDto;
const revisar = (extra: Partial<EntradaDeAlertas>) => alertasFiscales({ ventas: [], compras: [], pedidos: [], comprobantes: [], movimientos: [], regimen: 'rmt', fiscal: null, ...extra });
const textos = (extra: Partial<EntradaDeAlertas>) => revisar(extra).map((a) => a.texto).join('\n');

describe('el dinero que salió sin comprobante', () => {
  it('el egreso de una compra anotada tiene respaldo; el que no tiene compra, no', () => {
    const boleta = comprobanteDePrueba({ sentido: 'compra', tipo: '03', serie: 'B001', numero: '1', fechaEmision: '2026-12-10', baseCentimos: 11_800, igvCentimos: 0, totalCentimos: 11_800 });
    const compras = registroDeComprasDe({ comprobantes: [boleta], facturas: [], documentos: null }, DICIEMBRE);
    expect(textos({ compras, movimientos: [egreso(11_800)] })).not.toContain('Salieron');
    expect(textos({ compras: [], movimientos: [egreso(11_800)] })).toContain('Salieron S/ 118.00');
  });
});

describe('la boleta de venta y el documento del cliente', () => {
  const boleta = (total: number) => registroDeVentas([comprobanteDePrueba({ tipo: '03', serie: 'B001', contactoId: null, contactoNombre: null, contactoDocumentoTipo: null, contactoDocumentoNumero: null, baseCentimos: total, igvCentimos: 0, totalCentimos: total })], DICIEMBRE);
  it('se pide cuando supera S/ 700: con S/ 700 exactos, todavía no', () => {
    expect(textos({ ventas: boleta(70_000) })).not.toContain('sin documento del cliente');
    expect(textos({ ventas: boleta(70_001) })).toContain('Boletas de más de S/ 700 sin documento del cliente');
  });
});
