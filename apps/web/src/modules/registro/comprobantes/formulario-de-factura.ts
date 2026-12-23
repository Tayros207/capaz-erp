import { centimosSchema, ORIGEN_FACTURA_DE_PROVEEDOR, tipoPorSerie, type FacturaDto, type PoliticaFiscal } from '@capaz/shared';
import { formularioVacio, tiposDelSentido, type FormularioDeComprobante } from './formulario-comprobante.ts';

// Anotar como comprobante una factura que ya está en Compras: trae el proveedor, la serie, el número, la fecha y los importes.
// Sirve para declararla en otro mes o, si está en dólares, para darle su tipo de cambio. Lógica pura.

/** `otro_mes`: se propone el mes siguiente. `tipo_de_cambio`: se queda en su mes y pide el tipo de cambio. */
export type AccionDeFactura = 'otro_mes' | 'tipo_de_cambio';

type DatosDeFactura = Pick<FacturaDto, 'id' | 'proveedorId' | 'proveedorNombre' | 'serie' | 'numero' | 'comprobante' | 'tipo' | 'conRucDelComprador' | 'fecha' | 'moneda' | 'subtotalCentimos' | 'igvCentimos' | 'totalCentimos' | 'ordenCodigo'>;
type Entrada = {
  /** «RUC 20…» del proveedor, si se leyó. */
  documento: string | undefined;
  accion: AccionDeFactura;
  politica: Pick<PoliticaFiscal, 'reglasDeSerie' | 'tasaIgvMilesimas'>;
};

const MONEDAS = { USD: 'dólares', EUR: 'euros' } as const;

/** El mes que sigue a uno `AAAA-MM`. */
export function mesSiguiente(mes: string): string {
  const anio = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  return m === 12 ? `${anio + 1}-01` : `${anio}-${String(m + 1).padStart(2, '0')}`;
}

export function formularioDeFactura(f: DatosDeFactura, e: Entrada): FormularioDeComprobante {
  const serie = f.serie.trim().toUpperCase();
  const sugerido = tipoPorSerie(serie, e.politica.reglasDeSerie);
  const avisos = [
    f.moneda !== 'PEN' ? `Esta factura está en ${MONEDAS[f.moneda]}: escribe el tipo de cambio para que sume.` : '',
    /^\d{1,20}$/.test(f.numero.trim()) ? '' : 'El número de la factura en Compras no es solo dígitos: escríbelo como sale en el comprobante.',
  ].filter(Boolean);
  const noGravado = f.totalCentimos - f.subtotalCentimos - f.igvCentimos;
  return {
    ...formularioVacio('compra', f.fecha),
    // El tipo con que se registró en Compras. Antes de la 0057 todo quedó como factura: en ese caso la serie puede decir otra cosa.
    tipo: f.tipo === '01' && sugerido && tiposDelSentido('compra').includes(sugerido) ? sugerido : f.tipo,
    conRuc: f.conRucDelComprador,
    serie,
    numero: f.numero.trim(),
    contacto: { id: f.proveedorId, nombre: f.proveedorNombre, ...(e.documento && { detalle: e.documento }) },
    base: centimosSchema.parse(f.subtotalCentimos),
    igv: centimosSchema.parse(f.igvCentimos),
    noGravado: noGravado > 0 ? centimosSchema.parse(noGravado) : null,
    tasaIgv: e.politica.tasaIgvMilesimas,
    moneda: f.moneda,
    origen: { tipo: ORIGEN_FACTURA_DE_PROVEEDOR, id: f.id, codigo: f.comprobante },
    // El mes siguiente a la emisión siempre cabe en el plazo (mínimo un mes): la hoja revisa el que la persona elija.
    periodo: e.accion === 'otro_mes' ? mesSiguiente(f.fecha.slice(0, 7)) : '',
    notas: f.ordenCodigo ? `Orden ${f.ordenCodigo}` : '',
    aviso: avisos.join(' '),
  };
}
