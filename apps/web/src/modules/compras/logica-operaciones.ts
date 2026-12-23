import { daCreditoFiscal, NOMBRES_DE_COMPROBANTE, pideRucDelComprador, separarTotalConIgv, TIPOS_DE_DOCUMENTO_DE_COMPRA, tipoPorSerie, type Centimos, type ConciliacionDto, type EntradaDe, type EstadoDeSolicitudDeCompra, type FacturaDto } from '@capaz/shared';
import type { Opcion as OpcionDeRegistro } from '../../shared/ui/selector-de-registro.tsx';
import type { TonoDeInsignia } from '../../shared/ui/insignia.tsx';

// Reglas puras de las pantallas de solicitudes de compra y facturas del proveedor: sin React ni red.

export const ETIQUETA_DE_SOLICITUD: Readonly<Record<EstadoDeSolicitudDeCompra, string>> = {
  borrador: 'Borrador',
  pendiente: 'Pendiente de aprobar',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
  convertida: 'Convertida en orden',
  anulada: 'Anulada',
};

export const TONO_DE_SOLICITUD: Readonly<Record<EstadoDeSolicitudDeCompra, TonoDeInsignia>> = {
  borrador: 'neutro',
  pendiente: 'aviso',
  aprobada: 'info',
  rechazada: 'peligro',
  convertida: 'exito',
  anulada: 'neutro',
};

export const FILTROS_DE_SOLICITUD = {
  abiertas: 'Abiertas',
  pendiente: 'Pendientes de aprobar',
  aprobada: 'Aprobadas',
  convertida: 'Convertidas',
  rechazada: 'Rechazadas',
  anulada: 'Anuladas',
  todas: 'Todas',
} as const;

/** Qué se puede hacer con una solicitud según su estado (quién puede hacerlo lo decide el permiso). */
export const accionesDeSolicitud = (estado: EstadoDeSolicitudDeCompra) => ({
  enviar: estado === 'borrador',
  resolver: estado === 'pendiente',
  convertir: estado === 'aprobada',
  anular: estado === 'borrador' || estado === 'pendiente' || estado === 'aprobada',
});

export const ETIQUETA_DE_CONCILIACION: Readonly<Record<ConciliacionDto['estado'], string>> = {
  sin_orden: 'Sin orden',
  coincide: 'Cuadra',
  difiere: 'Difiere',
  otra_moneda: 'Otra moneda',
};

export const TONO_DE_CONCILIACION: Readonly<Record<ConciliacionDto['estado'], TonoDeInsignia>> = {
  sin_orden: 'neutro',
  coincide: 'exito',
  difiere: 'peligro',
  otra_moneda: 'aviso',
};

/** «+S/ 12.00 de más» o «S/ 5.00 de menos»; nulo si no hay diferencia que decir. */
export function textoDeDiferencia(centimos: number | null, soles: (c: number) => string): string | null {
  if (centimos === null || centimos === 0) return null;
  return `${soles(Math.abs(centimos))} ${centimos > 0 ? 'de más' : 'de menos'}`;
}

// --- Solicitud nueva ---

export type LineaDeSolicitud = { clave: number; producto: OpcionDeRegistro | null; descripcion: string; cantidad: number | null };
export type FormularioDeSolicitud = { area: string; necesariaEl: string; motivo: string; lineas: LineaDeSolicitud[] };
export type ErroresDeSolicitud = { lineas?: string; necesariaEl?: string };

export const lineaDeSolicitudVacia = (clave: number): LineaDeSolicitud => ({ clave, producto: null, descripcion: '', cantidad: null });
const llena = (l: LineaDeSolicitud) => l.producto !== null || l.descripcion.trim() !== '' || l.cantidad !== null;

export function validarSolicitud(f: FormularioDeSolicitud, hoy: string): ErroresDeSolicitud {
  const e: ErroresDeSolicitud = {};
  const llenas = f.lineas.filter(llena);
  if (llenas.length === 0) e.lineas = 'Agrega al menos una línea con lo que se necesita.';
  else if (llenas.some((l) => (!l.producto && !l.descripcion.trim()) || !l.cantidad || l.cantidad <= 0)) e.lineas = 'Cada línea necesita un producto o una descripción, y una cantidad mayor que cero.';
  if (f.necesariaEl && f.necesariaEl < hoy) e.necesariaEl = 'La fecha no puede ser anterior a hoy.';
  return e;
}

export function argumentosDeSolicitud(f: FormularioDeSolicitud): EntradaDe<'solicitud_crear'> {
  return {
    ...(f.area.trim() && { area: f.area.trim() }),
    ...(f.necesariaEl && { necesariaEl: f.necesariaEl }),
    ...(f.motivo.trim() && { motivo: f.motivo.trim() }),
    lineas: f.lineas.filter(llena).map((l) => ({
      ...(l.producto && { productoId: l.producto.id }),
      ...(l.descripcion.trim() && { descripcion: l.descripcion.trim() }),
      cantidadMilesimas: l.cantidad!,
    })),
  };
}

// --- Factura o boleta nueva ---

export type TipoDeDocumento = FacturaDto['tipo'];
export const nombreDeDocumento = (tipo: TipoDeDocumento): string => NOMBRES_DE_COMPROBANTE[tipo];
/** La factura y el recibo de servicios traen el IGV aparte; en lo demás el papel dice un solo total. */
export const pideSoloElTotal = (tipo: TipoDeDocumento): boolean => !daCreditoFiscal(tipo);
/** El tipo que dice la serie («B001» es boleta), mientras la persona no elija otro. */
export function tipoPorLaSerie(f: Pick<FormularioDeFactura, 'serie' | 'tipo' | 'tipoElegido'>): TipoDeDocumento {
  if (f.tipoElegido) return f.tipo;
  const sugerido = tipoPorSerie(f.serie);
  return TIPOS_DE_DOCUMENTO_DE_COMPRA.find((t) => t === sugerido) ?? f.tipo;
}

export type FormularioDeFactura = {
  proveedor: OpcionDeRegistro | null;
  ordenId: string;
  tipo: TipoDeDocumento;
  /** `true` si la persona eligió el tipo: desde ahí la serie ya no lo cambia. */
  tipoElegido: boolean;
  /** «Salió con mi RUC»: solo se pregunta en boletas y tickets. */
  conRuc: boolean;
  serie: string;
  numero: string;
  fecha: string;
  venceEl: string;
  moneda: 'PEN' | 'USD' | 'EUR';
  subtotal: Centimos | null;
  igv: Centimos | null;
  /** Lo que dice la boleta, con todo incluido. */
  total: Centimos | null;
  notas: string;
};
export type ErroresDeFactura = Partial<Record<'proveedor' | 'serie' | 'numero' | 'subtotal' | 'total' | 'venceEl', string>>;

export function validarFactura(f: FormularioDeFactura): ErroresDeFactura {
  const e: ErroresDeFactura = {};
  if (!f.proveedor) e.proveedor = 'Elige el proveedor.';
  if (!f.serie.trim()) e.serie = 'Escribe la serie.';
  if (!f.numero.trim()) e.numero = 'Escribe el número.';
  if (pideSoloElTotal(f.tipo)) {
    if (f.total === null || f.total <= 0) e.total = 'Escribe el total que dice el papel.';
  } else if (f.subtotal === null) e.subtotal = 'Escribe la base sin IGV.';
  if (f.venceEl && f.fecha && f.venceEl < f.fecha) e.venceEl = 'El vencimiento no puede ser anterior a la fecha.';
  return e;
}

/** Base e IGV que se guardan. Un proveedor del Nuevo RUS no cobra IGV y un «otro» no lo separa: todo el total va como base. */
function importesDeFactura(f: FormularioDeFactura, proveedorEsNuevoRus: boolean): { subtotalCentimos: number; igvCentimos: number } {
  if (!pideSoloElTotal(f.tipo)) return { subtotalCentimos: f.subtotal ?? 0, igvCentimos: f.igv ?? 0 };
  if (proveedorEsNuevoRus || !pideRucDelComprador(f.tipo)) return { subtotalCentimos: f.total ?? 0, igvCentimos: 0 };
  const r = separarTotalConIgv(f.total ?? 0);
  return { subtotalCentimos: r.baseCentimos, igvCentimos: r.igvCentimos };
}

export function argumentosDeFactura(f: FormularioDeFactura, proveedorEsNuevoRus = false): EntradaDe<'factura_registrar'> {
  return {
    proveedorId: f.proveedor!.id,
    ...(f.ordenId && { ordenId: f.ordenId }),
    tipo: f.tipo,
    ...(pideRucDelComprador(f.tipo) && { conRucDelComprador: f.conRuc }),
    serie: f.serie.trim(),
    numero: f.numero.trim(),
    ...(f.fecha && { fecha: f.fecha }),
    ...(f.venceEl && { venceEl: f.venceEl }),
    moneda: f.moneda,
    ...importesDeFactura(f, proveedorEsNuevoRus),
    ...(f.notas.trim() && { notas: f.notas.trim() }),
  };
}
