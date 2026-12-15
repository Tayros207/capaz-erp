import { formatearSoles, type ExportacionDeLoteDto } from '@capaz/shared';
import { BloqueDeDatos, HojaImprimible, LineaDeFirma, TablaImprimible, type DatosDeEmpresaImpresion } from '../../../shared/impresion/hoja-imprimible.tsx';
import { formatearFechaHora } from '../../../shared/formato/fechas.ts';
import { formatearDia } from '../logica.ts';
import { TEXTO_CORTO_DE_TIPO } from './logica-cuentas.ts';
import { agruparPorBanco, textoDeCantidadDePagos, textoDeCuentaPagadora, totalDeLaVista } from './logica-lotes.ts';

export const AVISO_DE_LOTE = 'Documento confidencial: lleva números de cuenta completos de los proveedores. Úsalo solo para pagar y no lo dejes impreso a la vista de otros.';

const COLUMNAS = [
  { clave: 'codigo', titulo: 'Pago', sinCorte: true },
  { clave: 'proveedor', titulo: 'Proveedor', secundaria: 'concepto' },
  { clave: 'tipo', titulo: 'Tipo', sinCorte: true },
  { clave: 'numero', titulo: 'Número de cuenta', sinCorte: true },
  { clave: 'titular', titulo: 'Titular' },
  { clave: 'monto', titulo: 'Monto', formato: 'soles', ancho: '28mm' },
] as const;

type Props = { exportacion: ExportacionDeLoteDto; empresa?: Partial<DatosDeEmpresaImpresion> | null; nombre: (id: string) => string };

/** La hoja del lote para pagar en el banco: ordenada por banco, con el número completo de cada cuenta y el subtotal de cada banco. */
export function DocumentoDeLote({ exportacion: e, empresa, nombre }: Props) {
  const { lote, imprimible: i } = e;
  const grupos = agruparPorBanco(i.filas);
  const total = totalDeLaVista(i);
  return (
    <HojaImprimible titulo={`Lote de pago ${lote.codigo}`} nombre={`Lote de pago ${lote.codigo}`} empresa={empresa} aviso={AVISO_DE_LOTE} vigencia={`Generado el ${formatearFechaHora(i.generadoEn)}`}>
      <BloqueDeDatos
        titulo="Datos del lote"
        columnas={3}
        pares={[
          { etiqueta: 'Fecha del lote', valor: formatearDia(lote.fecha) },
          { etiqueta: 'Pagos', valor: textoDeCantidadDePagos(i.filas.length) },
          { etiqueta: 'Total a pagar', valor: formatearSoles(total.totalCentimos) },
          { etiqueta: 'Se paga con', valor: textoDeCuentaPagadora(lote.cuentaPagadora) },
          { etiqueta: 'Generado por', valor: nombre(i.generadoPor) },
          { etiqueta: 'Veces exportado', valor: String(i.vecesExportado) },
        ]}
      />
      {grupos.map((g) => (
        <section key={g.banco} aria-label={`Pagos por ${g.nombreDeBanco}`} className="flex flex-col gap-1">
          <h2 className="text-[10pt] font-bold uppercase">{g.nombreDeBanco} · {textoDeCantidadDePagos(g.cantidad)}</h2>
          <TablaImprimible
            etiqueta={`Pagos por ${g.nombreDeBanco}`}
            densa
            columnas={[...COLUMNAS]}
            filas={g.filas.map((f) => ({ codigo: f.codigoDePago, proveedor: f.proveedor, concepto: f.concepto, tipo: TEXTO_CORTO_DE_TIPO[f.tipoNumero], numero: f.numero, titular: f.titular, monto: f.montoCentimos }))}
            totales={[{ etiqueta: `Subtotal ${g.nombreDeBanco}`, valor: formatearSoles(g.totalCentimos) }]}
          />
        </section>
      ))}
      <p className="evitar-corte text-right font-bold">Total del lote: {formatearSoles(total.totalCentimos)}</p>
      <div className="flex flex-wrap justify-between gap-x-8">
        <LineaDeFirma etiqueta="Preparó" />
        <LineaDeFirma etiqueta="Pagó en el banco" />
      </div>
    </HojaImprimible>
  );
}
