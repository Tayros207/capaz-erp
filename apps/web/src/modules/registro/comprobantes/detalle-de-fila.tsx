import type { ReactNode } from 'react';
import { formatearSoles, pideRucDelComprador, sustentoDeCompra, textoDeSustento, type ComprobanteDto, type FacturaDto } from '@capaz/shared';
import { comprobanteDe, type FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { importeEnMoneda } from './logica.ts';

// Lo que se anotó de un comprobante, tal como se anotó: importes en su moneda y sin signo. Una factura de Compras muestra
// lo que se registró allá.

type Dato = readonly [etiqueta: string, valor: ReactNode];

const dia = (fecha: string) => fecha.slice(0, 10).split('-').reverse().join('/');
const mesDe = (periodo: string) => periodo.split('-').reverse().join('/');

function importes(moneda: string, base: number, igv: number, noGravado: number, total: number): Dato[] {
  return [
    ['Base', importeEnMoneda(base, moneda)],
    ['IGV', importeEnMoneda(igv, moneda)],
    ...(noGravado !== 0 ? [['No gravado', importeEnMoneda(noGravado, moneda)] as const] : []),
    ['Total', importeEnMoneda(total, moneda)],
  ];
}

function datosDeComprobante(c: ComprobanteDto, f: FilaDeRegistro): Dato[] {
  return [
    ['Fecha de emisión', dia(c.fechaEmision)],
    ...(c.fechaVencimiento ? [['Vence', dia(c.fechaVencimiento)] as const] : []),
    ['Se declara en', mesDe(f.periodo)],
    ...importes(c.moneda, c.baseCentimos, c.igvCentimos, c.noGravadoCentimos, c.totalCentimos),
    ...(c.tipoCambioMilesimas !== null ? [['Tipo de cambio', (c.tipoCambioMilesimas / 1000).toFixed(3)], ['Total en soles', formatearSoles(Math.abs(f.totalCentimos))]] as const : []),
    ...(f.modifica ? [['Modifica a', f.modifica] as const] : []),
    ...(c.notas ? [['Descripción', c.notas] as const] : []),
    ...(c.creadoEn ? [['Anotado el', new Date(c.creadoEn).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })] as const] : []),
  ];
}

function datosDeFactura(x: FacturaDto, f: FilaDeRegistro): Dato[] {
  return [
    ['Fecha de emisión', dia(f.fecha)],
    ...(x.venceEl ? [['Vence', dia(x.venceEl)] as const] : []),
    ['Se declara en', mesDe(f.periodo)],
    ...importes(f.moneda, f.baseCentimos, f.igvCentimos, f.noGravadoCentimos, f.totalCentimos),
    ...(x.ordenCodigo ? [['Orden de compra', x.ordenCodigo] as const] : []),
    ...(x.notas ? [['Descripción', x.notas] as const] : []),
  ];
}

const RUC: Record<'true' | 'false' | 'null', string> = { true: 'Sí', false: 'No', null: 'Sin dato' };

/** Solo en boletas y tickets de compra: si salió con el RUC de la empresa y qué vale. */
function datosDeSustento(f: FilaDeRegistro, esCompra: boolean): Dato[] {
  if (!esCompra || !pideRucDelComprador(f.tipo)) return [];
  const s = sustentoDeCompra({ tipo: f.tipo, conRucDelComprador: f.conRucDelComprador, proveedorEsNuevoRus: f.proveedorEsNuevoRus });
  return [['Salió con mi RUC', RUC[`${f.conRucDelComprador}`]], ['Qué vale', textoDeSustento(s, null)]];
}

const A_TODO_LO_ANCHO: readonly string[] = ['Descripción', 'Qué vale'];

export function DetalleDeFila({ f, comprobante, factura }: { f: FilaDeRegistro; comprobante: ComprobanteDto | undefined; factura: FacturaDto | undefined }) {
  const propios = f.fuente === 'compras' ? factura && datosDeFactura(factura, f) : comprobante && datosDeComprobante(comprobante, f);
  if (!propios) return null;
  const documento = f.documentoNumero ? `${f.documentoTipo?.toUpperCase() ?? ''} ${f.documentoNumero}`.trim() : '';
  const datos: Dato[] = [['Serie y número', comprobanteDe(f)], ...(documento ? [['Documento', documento] as const] : []), ...propios, ...datosDeSustento(f, f.fuente === 'compras' || comprobante?.sentido === 'compra')];
  return (
    <dl className="m-0 mt-2 grid grid-cols-2 gap-x-4 gap-y-2 rounded-control border border-borde p-3 sm:grid-cols-4">
      {datos.map(([etiqueta, valor]) => (
        <div key={etiqueta} className={A_TODO_LO_ANCHO.includes(etiqueta) ? 'col-span-full min-w-0' : 'min-w-0'}>
          <dt className="text-texto-suave">{etiqueta}</dt>
          <dd className="m-0 break-words tabular-nums text-texto">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}
