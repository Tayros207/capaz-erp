import { formatearSoles, NOMBRE_DE_MEDIO_AL_PERSONAL, type PagoAlPersonalDto } from '@capaz/shared';
import { BloqueDeDatos, HojaImprimible, LineaDeFirma, TablaImprimible, type DatosDeEmpresaImpresion } from '../../shared/impresion/hoja-imprimible.tsx';
import { formatearDia } from './logica.ts';
import { filasDeLaCuenta, quedaPorDescontar, textoDePeriodo } from './logica-pagos.ts';

// La constancia de pago: lo que el trabajador firma al recibir. Solo dibuja lo que guardó el servidor. Es un documento
// interno del negocio: no es boleta de pago ni reemplaza a la planilla.

export const AVISO_DE_CONSTANCIA_DE_PAGO = 'Documento interno. No es boleta de pago.';

const COLUMNAS = [
  { clave: 'concepto', titulo: 'Concepto' },
  { clave: 'monto', titulo: 'Monto', alineacion: 'derecha', ancho: '36mm', sinCorte: true },
] as const;

export function HojaDeConstanciaDePago({ pago, datos }: { pago: PagoAlPersonalDto; datos?: Partial<DatosDeEmpresaImpresion> | null }) {
  const anulada = pago.estado === 'anulado';
  const suelto = pago.tipo === 'suelto';
  const queda = quedaPorDescontar(pago);
  const medio = pago.medioDePago ? [NOMBRE_DE_MEDIO_AL_PERSONAL[pago.medioDePago], pago.numeroDeOperacion ? `operación ${pago.numeroDeOperacion}` : ''].filter(Boolean).join(' · ') : null;
  return (
    <HojaImprimible titulo={`Constancia de pago ${pago.codigo ?? ''}${anulada ? ' · ANULADA' : ''}`} para={pago.colaboradorNombre} empresa={datos} formato="a5" aviso={AVISO_DE_CONSTANCIA_DE_PAGO} vigencia={pago.pagadoEl ? `Pagado el ${formatearDia(pago.pagadoEl)}` : null} unaSolaHoja>
      {anulada ? <p className="font-bold">Este pago fue anulado{pago.motivoAnulacion ? `: ${pago.motivoAnulacion}` : ''}. Esta constancia ya no vale.</p> : null}
      <BloqueDeDatos
        pares={[
          { etiqueta: 'Trabajador', valor: pago.colaboradorNombre },
          { etiqueta: 'Documento', valor: pago.colaboradorDocumento },
          suelto ? { etiqueta: 'Concepto', valor: `Pago suelto: ${pago.nota ?? ''}` } : { etiqueta: 'Período', valor: `Del ${textoDePeriodo({ desde: pago.periodoDesde, hasta: pago.periodoHasta })}` },
          { etiqueta: 'Medio de pago', valor: medio },
        ]}
      />
      <TablaImprimible etiqueta="La cuenta del pago" columnas={[...COLUMNAS]} filas={filasDeLaCuenta(pago)} totales={[{ etiqueta: 'A pagar', valor: formatearSoles(pago.aPagarCentimos), destacado: true }]} />
      {queda > 0 && !anulada ? <p className="evitar-corte">De sus adelantos le queda por descontar {formatearSoles(queda)}.</p> : null}
      {pago.nota && !suelto ? <p className="evitar-corte">Nota: {pago.nota}</p> : null}
      {anulada ? null : (
        <div className="flex flex-wrap justify-between gap-x-6">
          <LineaDeFirma etiqueta="Recibí conforme" detalle={[pago.colaboradorNombre, pago.colaboradorDocumento].filter(Boolean).join(' · ')} />
          <LineaDeFirma etiqueta="Entregado por" />
        </div>
      )}
    </HojaImprimible>
  );
}
