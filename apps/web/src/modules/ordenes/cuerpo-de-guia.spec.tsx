import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CuerpoDeGuia } from './cuerpo-de-guia.tsx';
import { TEXTO_DE_CONFORMIDAD, type GuiaParaImprimir } from './guias.ts';

const guia = (traslado: Partial<GuiaParaImprimir['traslado']> = {}): GuiaParaImprimir => ({
  codigo: 'G001-000007', estado: 'emitida', destinatarioNombre: 'Imprenta Sol', fechaEmision: '2026-11-19', pedidos: ['PED-1'],
  traslado: { fechaTraslado: '2026-11-19', destinatarioDocumento: 'RUC 20123456789', destinatarioTelefono: '', puntoPartida: 'Av. Lima 1', puntoLlegada: 'Jr. Cusco 2', motivo: 'venta', motivoDetalle: '', modalidad: 'privado', transportista: '', conductor: '', licencia: '', placa: '', bultos: '', observaciones: '', ...traslado },
  lineas: [{ pedido: 'PED-1', descripcion: 'Volantes', unidad: 'millar', cantidadMilesimas: 2500 }],
  anulacion: null,
});
const html = (g: GuiaParaImprimir) => renderToStaticMarkup(<CuerpoDeGuia guia={g} />);

describe('CuerpoDeGuia · lo que sale impreso', () => {
  it('lo escrito en paquetes sale como «Paquetes», ya no como «Bultos»', () => {
    const h = html(guia({ bultos: '3 cajas' }));
    expect(h).toContain('Paquetes');
    expect(h).toContain('3 cajas');
    expect(h).not.toContain('Bultos');
  });

  it('sin paquetes ni observaciones no sale esa parte, ni una fila de rayas', () => {
    const h = html(guia());
    expect(h).not.toContain('Paquetes');
    expect(h).not.toContain('Observaciones');
    expect(h).not.toContain('Bultos');
  });

  it('solo sale lo que se escribió: observaciones sin paquetes', () => {
    const h = html(guia({ observaciones: 'Entregar por la puerta lateral' }));
    expect(h).toContain('Observaciones');
    expect(h).not.toContain('Paquetes');
  });

  it('sale lista para firmar: frase de conformidad y firma de quien entrega y de quien recibe', () => {
    const h = html(guia());
    expect(h).toContain(TEXTO_DE_CONFORMIDAD);
    expect(h).toContain('Entregado por');
    expect(h).toContain('Recibido conforme');
    expect(h).toContain('Nombre, DNI, fecha y hora');
  });

  it('documento y teléfono salen cada uno solo si la guía lo trae', () => {
    const con = html(guia({ destinatarioTelefono: '987654321' }));
    expect(con).toContain('Documento');
    expect(con).toContain('Teléfono');
    expect(con).toContain('987654321');
    expect(html(guia())).not.toContain('Teléfono');
    expect(html(guia({ destinatarioDocumento: '' }))).not.toContain('Documento');
  });
});
