import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ExportacionDeLoteDto, FilaDeExportacion } from '@capaz/shared';
import { AvisoDeUnSoloUsuario, CajaDeProblema, TextoDePlazo } from './piezas.tsx';
import { BarraDeSeleccion } from './barra-de-seleccion.tsx';
import { AVISO_DE_LOTE, DocumentoDeLote } from './documento-de-lote.tsx';

const fila = (banco: FilaDeExportacion['banco'], nombreDeBanco: string, codigo: string, numero: string, montoCentimos: number): FilaDeExportacion => ({
  pagoId: codigo, codigoDePago: codigo, proveedor: `Prov ${codigo}`, banco, nombreDeBanco, tipoNumero: banco === 'yape' ? 'celular' : 'cuenta', numero, titular: `Titular ${codigo}`, montoCentimos, moneda: 'PEN', concepto: 'Papel',
});
const exportacion = (total = 35_050): ExportacionDeLoteDto => ({
  lote: {
    id: 'l', codigo: 'LOT-2026-0001', numero: 1, anio: 2026, fecha: '2026-12-15', estado: 'exportado', moneda: 'PEN', totalCentimos: total, cantidadDePagos: 3, cantidadPagados: 0, totalPagadoCentimos: 0, cuentaId: null, cuentaNombre: null,
    cuentaPagadora: { alias: 'BCP soles empresa', banco: 'bcp', ultimos4: '4821' }, exportadoPor: 'u1', exportadoEn: '2026-12-15T15:00:00.000Z', cerradoEn: null, anuladoPor: null, anuladoEn: null, motivoAnulacion: null, creadoPor: 'u1', creadoEn: '2026-12-15T14:00:00.000Z',
  },
  archivo: { nombre: 'lote.csv', tipoMime: 'text/csv', contenido: '' },
  imprimible: {
    generadoEn: '2026-12-15T15:00:00.000Z', generadoPor: 'u1', vecesExportado: 2, totalCentimos: total,
    filas: [fila('bcp', 'BCP', 'PAG-1', '19401234567890', 10_050), fila('bcp', 'BCP', 'PAG-2', '19409876543210', 20_000), fila('yape', 'Yape', 'PAG-3', '912345678', 5_000)],
    porBanco: [],
  },
});
const pintar = (e = exportacion()) => renderToStaticMarkup(<DocumentoDeLote exportacion={e} empresa={{ razonSocial: 'Gráfica Andina SAC', ruc: '20123456789' }} nombre={() => 'Ana Pérez'} />);

describe('DocumentoDeLote', () => {
  it('lleva el número de cuenta completo de cada pago, agrupado por banco con su subtotal', () => {
    const h = pintar();
    for (const t of ['LOT-2026-0001', '19401234567890', '19409876543210', '912345678', 'BCP · 2 pagos', 'Yape · 1 pago', 'Subtotal BCP', 'S/ 300.50', 'Subtotal Yape', 'S/ 50.00', 'Total del lote: S/ 350.50', 'BCP soles empresa · BCP ···4821']) {
      expect(h, t).toContain(t);
    }
    expect(h.indexOf('BCP · 2 pagos')).toBeLessThan(h.indexOf('Yape · 1 pago'));
  });
  it('avisa que es confidencial, dice quién lo generó por su nombre y deja firmar', () => {
    const h = pintar();
    expect(h).toContain(AVISO_DE_LOTE);
    expect(h).toContain('Ana Pérez');
    expect(h).toContain('Pagó en el banco');
    expect(h).not.toContain('>u1<');
  });
});

describe('piezas de la bandeja', () => {
  it('el aviso del modo de un solo usuario dice exactamente lo acordado', () => {
    expect(renderToStaticMarkup(<AvisoDeUnSoloUsuario />)).toContain('Modo de un solo usuario activado: una misma persona programa, aprueba y paga. Los límites siguen valiendo.');
  });
  it('el plazo vencido dice con palabras que venció, no solo con color', () => {
    expect(renderToStaticMarkup(<TextoDePlazo plazo={{ texto: 'Venció hace 3 días', tono: 'peligro' }} />)).toContain('Venció hace 3 días');
    expect(renderToStaticMarkup(<TextoDePlazo plazo={null} />)).toBe('');
  });
  it('la caja de problema lista cada pago con su razón', () => {
    const h = renderToStaticMarkup(<CajaDeProblema titulo="No se armó el lote" lineas={['PAG-1: sin cuenta', 'PAG-2: deuda cerrada']} />);
    expect(h).toContain('role="alert"');
    expect(h).toContain('PAG-1: sin cuenta');
    expect(h).toContain('PAG-2: deuda cerrada');
  });
  it('la barra de selección no sale sin elegidos y suma lo elegido en soles', () => {
    expect(renderToStaticMarkup(<BarraDeSeleccion cantidad={0} totalCentimos={0} alLimpiar={() => undefined}>x</BarraDeSeleccion>)).toBe('');
    const h = renderToStaticMarkup(<BarraDeSeleccion cantidad={2} totalCentimos={123_450} alLimpiar={() => undefined}><button type="button">Aprobar</button></BarraDeSeleccion>);
    expect(h).toContain('2 elegidos');
    expect(h).toContain('S/ 1,234.50');
    expect(h).toContain('Aprobar');
  });
});
