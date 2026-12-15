import { describe, expect, it } from 'vitest';
import type { GuiaCompletaDto } from '@capaz/shared';
import { TEXTO_DE_CONFORMIDAD, filasDeGuia, guiaParaImprimirDesde, paresDeDestinatario, paresDeTraslado, renglonesDeGuia, tituloDeGuia, trasladoInicial, formatoDeGuia, type DatosDeTraslado } from './guias.ts';

const guia = (extra: Partial<GuiaCompletaDto> = {}): GuiaCompletaDto => ({
  id: 'g1', codigo: 'G001-000007', serie: 'G001', numero: 7, estado: 'emitida', clienteId: 'c1', destinatarioNombre: 'Imprenta Sol', destinatarioDocumento: 'RUC 20123456789', destinatarioTelefono: '987654321',
  fechaEmision: '2026-11-19', fechaTraslado: '2026-11-20', puntoPartida: 'Av. Lima 1', puntoLlegada: 'Jr. Cusco 2', motivo: 'venta', motivoDetalle: null, modalidad: 'privado',
  transportista: null, conductor: 'Luis', licencia: 'Q123', placa: 'ABC-123', bultos: '2 cajas', observaciones: null, pedidos: [{ id: 'p1', codigo: 'PED-1' }], lineas: 2,
  anuladoEn: null, motivoAnulacion: null, creadoPor: 'u1', creadoEn: '2026-11-19T10:00:00.000Z', anuladoPor: null, anuladoPorNombre: null, creadoPorNombre: 'Dueña',
  detalle: [
    { id: 'l2', posicion: 1, pedidoId: null, pedidoCodigo: null, pedidoLineaId: null, productoId: null, descripcion: 'Flete', unidad: 'unidad', cantidadMilesimas: 1000 },
    { id: 'l1', posicion: 0, pedidoId: 'p1', pedidoCodigo: 'PED-1', pedidoLineaId: 'pl1', productoId: null, descripcion: 'Volantes', unidad: 'millar', cantidadMilesimas: 2500 },
  ],
  ...extra,
});

describe('traslado inicial', () => {
  it('parte de la empresa y del cliente, con venta y transporte privado', () => {
    const t = trasladoInicial('2026-11-19', { direccionFiscal: 'Av. Lima 1' }, { documento: 'RUC 20123456789', telefono: '987654321', direccion: 'Jr. Cusco 2' });
    expect(t).toMatchObject({ fechaTraslado: '2026-11-19', puntoPartida: 'Av. Lima 1', puntoLlegada: 'Jr. Cusco 2', destinatarioDocumento: 'RUC 20123456789', destinatarioTelefono: '987654321', motivo: 'venta', modalidad: 'privado' });
  });
  it('sin empresa ni cliente deja los textos vacíos', () => {
    expect(trasladoInicial('2026-11-19', null, null)).toMatchObject({ puntoPartida: '', puntoLlegada: '', destinatarioDocumento: '', destinatarioTelefono: '' });
  });
});

describe('pares de traslado', () => {
  const base = trasladoInicial('2026-11-19', null, null);
  it('con transporte privado no pide empresa transportista', () => {
    expect(paresDeTraslado(base).map((p) => p.etiqueta)).not.toContain('Empresa transportista');
  });
  it('con transporte público sí', () => {
    expect(paresDeTraslado({ ...base, modalidad: 'publico', transportista: 'Olva' })).toContainEqual({ etiqueta: 'Empresa transportista', valor: 'Olva' });
  });
  it('«Otro» lleva su detalle', () => {
    expect(paresDeTraslado({ ...base, motivo: 'otro', motivoDetalle: 'Muestra' })).toContainEqual({ etiqueta: 'Motivo del traslado', valor: 'Otro: Muestra' });
    expect(paresDeTraslado({ ...base, motivo: 'entrega_de_trabajo' })).toContainEqual({ etiqueta: 'Motivo del traslado', valor: 'Entrega de trabajo terminado' });
  });
  it('conductor con su licencia', () => {
    expect(paresDeTraslado({ ...base, conductor: 'Luis', licencia: 'Q123' })).toContainEqual({ etiqueta: 'Conductor', valor: 'Luis · Licencia Q123' });
  });
});

describe('guía guardada para imprimir', () => {
  it('ordena las líneas por posición y copia lo guardado', () => {
    const g = guiaParaImprimirDesde(guia());
    expect(g.lineas.map((l) => l.descripcion)).toEqual(['Volantes', 'Flete']);
    expect(g.pedidos).toEqual(['PED-1']);
    expect(g.traslado).toMatchObject({ puntoLlegada: 'Jr. Cusco 2', observaciones: '', motivoDetalle: '', fechaTraslado: '2026-11-20' });
    expect(g.anulacion).toBeNull();
  });
  it('trae la anulación si está anulada', () => {
    const g = guiaParaImprimirDesde(guia({ estado: 'anulada', anuladoEn: '2026-11-19T12:00:00.000Z', motivoAnulacion: 'Error' }));
    expect(g.anulacion).toEqual({ en: '2026-11-19T12:00:00.000Z', motivo: 'Error' });
  });
  it('filas con pedido y cantidad; la libre no tiene pedido', () => {
    expect(filasDeGuia(guiaParaImprimirDesde(guia()).lineas)).toEqual([
      { n: 1, pedido: 'PED-1', descripcion: 'Volantes', cantidad: '2.5 millar' },
      { n: 2, pedido: '—', descripcion: 'Flete', cantidad: '1 unidad' },
    ]);
  });
  it('el destinatario lleva cliente, documento, teléfono, pedidos y fecha', () => {
    expect(paresDeDestinatario(guiaParaImprimirDesde(guia())).map((p) => p.valor)).toEqual(['Imprenta Sol', 'RUC 20123456789', '987654321', 'PED-1', '19/11/2026']);
  });
  it.each([
    ['con los dos', 'RUC 20123456789', '987654321', ['Cliente', 'Documento', 'Teléfono', 'Pedidos', 'Fecha de emisión']],
    ['solo con documento', 'RUC 20123456789', null, ['Cliente', 'Documento', 'Pedidos', 'Fecha de emisión']],
    ['solo con teléfono', null, '987654321', ['Cliente', 'Teléfono', 'Pedidos', 'Fecha de emisión']],
    ['sin ninguno', null, null, ['Cliente', 'Pedidos', 'Fecha de emisión']],
  ])('%s, cada uno sale solo si la guía lo trae', (_caso, destinatarioDocumento, destinatarioTelefono, etiquetas) => {
    expect(paresDeDestinatario(guiaParaImprimirDesde(guia({ destinatarioDocumento, destinatarioTelefono }))).map((p) => p.etiqueta)).toEqual(etiquetas);
  });
});

describe('título', () => {
  it('con código, anulada y por emitir', () => {
    expect(tituloDeGuia({ codigo: 'G001-000007', estado: 'emitida' })).toBe('Guía de entrega G001-000007');
    expect(tituloDeGuia({ codigo: 'G001-000007', estado: 'anulada' })).toBe('Guía de entrega G001-000007 — ANULADA');
    expect(tituloDeGuia({ codigo: null, estado: 'emitida' })).toBe('Guía de entrega (por emitir)');
  });
});

describe('formatoDeGuia', () => {
  const con = (lineas: number, descripcion = 'Volantes', traslado: Partial<DatosDeTraslado> = {}) => {
    const g = guiaParaImprimirDesde(guia());
    return { destinatarioNombre: 'Imprenta Sol', traslado: { ...g.traslado, bultos: '', observaciones: '', modalidad: 'privado' as const, ...traslado }, lineas: Array.from({ length: lineas }, () => ({ pedido: null, descripcion, unidad: 'unidad', cantidadMilesimas: 1000 })) };
  };

  it('nunca sale en cuarto de hoja: con todo lo que lleva la guía ni una línea cabe', () => {
    expect(formatoDeGuia(con(1))).toBe('a5');
    expect(formatoDeGuia(con(1))).not.toBe('a6');
  });

  it('una guía corta sale en media hoja y la que no cabe en media hoja, en A4', () => {
    expect(formatoDeGuia(con(8))).toBe('a5');
    expect(formatoDeGuia(con(9))).toBe('a4');
  });

  it('las líneas largas se parten y ocupan más: la misma cantidad de líneas pasa a A4', () => {
    const larga = 'Tarjetas de presentación couché 300 g, full color, acabado mate con laminado';
    expect(formatoDeGuia(con(2, larga))).toBe('a5');
    expect(formatoDeGuia(con(5, larga))).toBe('a4');
  });

  it('paquetes u observaciones escritos le quitan lugar a las líneas', () => {
    expect(formatoDeGuia(con(6))).toBe('a5');
    expect(formatoDeGuia(con(6, 'Volantes', { bultos: '3 cajas' }))).toBe('a4');
  });

  it('una guía por empresa transportista ocupa una fila más', () => {
    expect(renglonesDeGuia(con(2, 'Volantes', { modalidad: 'publico' }))).toBe(renglonesDeGuia(con(2)) + 1);
  });
});

describe('lo que firma quien recibe', () => {
  it('la guía deja dicho que se recibió completa y en buen estado', () => {
    expect(TEXTO_DE_CONFORMIDAD).toBe('Recibí conforme los bienes detallados, completos y en buen estado.');
  });
});
