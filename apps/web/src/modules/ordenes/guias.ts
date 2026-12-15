import type { FormatoDeHoja } from '../../shared/impresion/logica-impresion.ts';
import type { GuiaCompletaDto, EstadoDeGuia, MotivoDeTraslado, ModalidadDeTraslado } from '@capaz/shared';
import { formatearCantidad } from '../../shared/formato/milesimas.ts';
import type { TonoDeInsignia } from '../../shared/ui/insignia.tsx';
import { formatearDia } from './logica.ts';

// Lógica pura de la guía de entrega: etiquetas, datos de traslado y lo que se imprime. Sin React ni red.

export const ETIQUETA_DE_MOTIVO: Readonly<Record<MotivoDeTraslado, string>> = {
  venta: 'Venta',
  entrega_de_trabajo: 'Entrega de trabajo terminado',
  traslado_entre_locales: 'Traslado a otro local',
  otro: 'Otro',
};

export const ETIQUETA_DE_MODALIDAD: Readonly<Record<ModalidadDeTraslado, string>> = {
  privado: 'Transporte privado (propio)',
  publico: 'Transporte público (tercero)',
};

export const ETIQUETA_DE_ESTADO_DE_GUIA: Readonly<Record<EstadoDeGuia, string>> = { emitida: 'Emitida', anulada: 'Anulada' };
export const TONO_DE_ESTADO_DE_GUIA: Readonly<Record<EstadoDeGuia, TonoDeInsignia>> = { emitida: 'exito', anulada: 'peligro' };

export const AVISO_DE_GUIA = 'Guía de entrega interna, sin valor tributario';

/** Lo que firma quien recibe: así la guía firmada deja constancia de que llegó completa y bien. */
export const TEXTO_DE_CONFORMIDAD = 'Recibí conforme los bienes detallados, completos y en buen estado.';

/** Los datos del traslado como se escriben en el formulario: todo texto, salvo motivo y modalidad. */
export type DatosDeTraslado = {
  fechaTraslado: string;
  destinatarioDocumento: string;
  destinatarioTelefono: string;
  puntoPartida: string;
  puntoLlegada: string;
  motivo: MotivoDeTraslado;
  motivoDetalle: string;
  modalidad: ModalidadDeTraslado;
  transportista: string;
  conductor: string;
  licencia: string;
  placa: string;
  bultos: string;
  observaciones: string;
};

/** Valores de partida: hoy, venta, transporte propio, la dirección fiscal como partida y el cliente como llegada. */
export function trasladoInicial(
  hoy: string,
  empresa: { direccionFiscal?: string | null } | null | undefined,
  cliente: { documento?: string | null; telefono?: string | null; direccion?: string | null } | null | undefined,
): DatosDeTraslado {
  return {
    fechaTraslado: hoy,
    destinatarioDocumento: cliente?.documento ?? '',
    destinatarioTelefono: cliente?.telefono ?? '',
    puntoPartida: empresa?.direccionFiscal ?? '',
    puntoLlegada: cliente?.direccion ?? '',
    motivo: 'venta',
    motivoDetalle: '',
    modalidad: 'privado',
    transportista: '',
    conductor: '',
    licencia: '',
    placa: '',
    bultos: '',
    observaciones: '',
  };
}

export type LineaParaImprimir = { pedido: string | null; descripcion: string; unidad: string; cantidadMilesimas: number };

/** Todo lo que lleva la hoja: sirve igual para la vista previa (sin código) y para la guía guardada. */
export type GuiaParaImprimir = {
  codigo: string | null;
  estado: EstadoDeGuia;
  destinatarioNombre: string;
  fechaEmision: string;
  pedidos: string[];
  traslado: DatosDeTraslado;
  lineas: LineaParaImprimir[];
  anulacion: { en: string; motivo: string } | null;
};

export function guiaParaImprimirDesde(g: GuiaCompletaDto): GuiaParaImprimir {
  return {
    codigo: g.codigo,
    estado: g.estado,
    destinatarioNombre: g.destinatarioNombre,
    fechaEmision: g.fechaEmision,
    pedidos: g.pedidos.map((p) => p.codigo),
    traslado: {
      fechaTraslado: g.fechaTraslado,
      destinatarioDocumento: g.destinatarioDocumento ?? '',
      destinatarioTelefono: g.destinatarioTelefono ?? '',
      puntoPartida: g.puntoPartida,
      puntoLlegada: g.puntoLlegada,
      motivo: g.motivo,
      motivoDetalle: g.motivoDetalle ?? '',
      modalidad: g.modalidad,
      transportista: g.transportista ?? '',
      conductor: g.conductor ?? '',
      licencia: g.licencia ?? '',
      placa: g.placa ?? '',
      bultos: g.bultos ?? '',
      observaciones: g.observaciones ?? '',
    },
    lineas: [...g.detalle]
      .sort((a, b) => a.posicion - b.posicion)
      .map((l) => ({ pedido: l.pedidoCodigo, descripcion: l.descripcion, unidad: l.unidad, cantidadMilesimas: l.cantidadMilesimas })),
    anulacion: g.anuladoEn ? { en: g.anuladoEn, motivo: g.motivoAnulacion ?? '' } : null,
  };
}

/** «Guía de entrega G001-000007», con «— ANULADA» si está anulada y «(por emitir)» en la vista previa. */
export function tituloDeGuia(g: Pick<GuiaParaImprimir, 'codigo' | 'estado'>): string {
  if (!g.codigo) return 'Guía de entrega (por emitir)';
  return `Guía de entrega ${g.codigo}${g.estado === 'anulada' ? ' — ANULADA' : ''}`;
}

export function paresDeDestinatario(g: GuiaParaImprimir): Array<{ etiqueta: string; valor: string }> {
  // Documento y teléfono salen cada uno solo si la guía lo trae: sin dato no queda un recuadro con una raya.
  const siTiene = (etiqueta: string, valor: string) => (valor.trim() === '' ? [] : [{ etiqueta, valor }]);
  return [
    { etiqueta: 'Cliente', valor: g.destinatarioNombre },
    ...siTiene('Documento', g.traslado.destinatarioDocumento),
    ...siTiene('Teléfono', g.traslado.destinatarioTelefono),
    { etiqueta: 'Pedidos', valor: g.pedidos.join(', ') },
    { etiqueta: 'Fecha de emisión', valor: formatearDia(g.fechaEmision) },
  ];
}

/** Pares del bloque de traslado. Con transporte privado no hay empresa transportista. */
export function paresDeTraslado(t: DatosDeTraslado): Array<{ etiqueta: string; valor: string }> {
  const motivo = t.motivo === 'otro' && t.motivoDetalle ? `${ETIQUETA_DE_MOTIVO.otro}: ${t.motivoDetalle}` : ETIQUETA_DE_MOTIVO[t.motivo];
  return [
    { etiqueta: 'Inicio del traslado', valor: t.fechaTraslado ? formatearDia(t.fechaTraslado) : '' },
    { etiqueta: 'Motivo del traslado', valor: motivo },
    { etiqueta: 'Punto de partida', valor: t.puntoPartida },
    { etiqueta: 'Punto de llegada', valor: t.puntoLlegada },
    { etiqueta: 'Modalidad', valor: ETIQUETA_DE_MODALIDAD[t.modalidad] },
    ...(t.modalidad === 'publico' ? [{ etiqueta: 'Empresa transportista', valor: t.transportista }] : []),
    { etiqueta: 'Conductor', valor: [t.conductor, t.licencia ? `Licencia ${t.licencia}` : ''].filter(Boolean).join(' · ') },
    { etiqueta: 'Placa del vehículo', valor: t.placa },
  ];
}

export type FilaDeGuia = { n: number; pedido: string; descripcion: string; cantidad: string };

export const filasDeGuia = (lineas: readonly LineaParaImprimir[]): FilaDeGuia[] =>
  lineas.map((l, i) => ({ n: i + 1, pedido: l.pedido ?? '—', descripcion: l.descripcion, cantidad: formatearCantidad(l.cantidadMilesimas, l.unidad) }));

// La guía lleva mucho fuera de la tabla (destinatario, traslado, paquetes, conformidad y dos firmas): en un cuarto de hoja (A6) no
// cabe ni con una línea. Se midió imprimiendo con datos reales: en media hoja (A5) caben unos 10 renglones de tabla con todo lo demás
// escrito; en A4, unos 18. Por eso el formato sale de lo que de verdad ocupa la guía, no solo de cuántas líneas tiene.
const CARACTERES_POR_RENGLON_EN_A5 = 38;
const RENGLONES_QUE_CABEN_EN_A5 = 8;

/** Cuánto ocupa la guía en renglones de tabla de media hoja: las líneas (que se parten si son largas), más lo que suman paquetes, observaciones y datos largos. */
export function renglonesDeGuia(g: Pick<GuiaParaImprimir, 'lineas' | 'traslado' | 'destinatarioNombre'>): number {
  const t = g.traslado;
  const deLineas = g.lineas.reduce((s, l) => s + Math.max(1, Math.ceil(l.descripcion.trim().length / CARACTERES_POR_RENGLON_EN_A5)), 0);
  const hayExtras = t.bultos.trim() !== '' || t.observaciones.trim() !== '';
  const extras = hayExtras ? 3 + Math.floor(t.observaciones.trim().length / 100) : 0;
  const largos = (g.destinatarioNombre.length > 40 ? 1 : 0) + (t.puntoLlegada.length > 45 ? 1 : 0) + (t.puntoPartida.length > 45 ? 1 : 0);
  return deLineas + extras + largos + (t.modalidad === 'publico' ? 1 : 0);
}

/** Una guía corta sale en media hoja (A5) y el resto en A4, para que quede en UNA sola hoja. Si ni A4 alcanza, sigue en una segunda. */
export const formatoDeGuia = (g: Pick<GuiaParaImprimir, 'lineas' | 'traslado' | 'destinatarioNombre'>): FormatoDeHoja => (renglonesDeGuia(g) <= RENGLONES_QUE_CABEN_EN_A5 ? 'a5' : 'a4');
