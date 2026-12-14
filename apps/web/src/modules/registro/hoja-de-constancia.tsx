import type { ConstanciaDto } from '@capaz/shared';
import { BloqueDeDatos, HojaImprimible, LineaDeFirma, TablaImprimible, type DatosDeEmpresaImpresion } from '../../shared/impresion/hoja-imprimible.tsx';
import { normalizarEmpresa } from '../../shared/impresion/logica-impresion.ts';
import { AVISO_DE_CONSTANCIA, cambiosDelTotal, declaracionDeConstancia, diaDeInstante, filasDePagos, totalPagado, totalesDeConstancia } from './constancia.ts';
import { montoEnLetras } from './monto-en-letras.ts';

// El documento de la constancia de cancelación. Solo dibuja lo que guardó el servidor: no consulta nada.

const COLUMNAS = [
  { clave: 'fecha', titulo: 'Fecha', sinCorte: true },
  { clave: 'codigo', titulo: 'Operación', sinCorte: true },
  { clave: 'medio', titulo: 'Medio de pago' },
  { clave: 'monto', titulo: 'Monto', formato: 'soles', ancho: '40mm' },
] as const;

export function HojaDeConstancia({ c, datos }: { c: ConstanciaDto; datos?: Partial<DatosDeEmpresaImpresion> | null }) {
  const empresa = normalizarEmpresa(datos);
  const anulada = c.estado === 'anulada';
  const cambios = cambiosDelTotal(c);
  return (
    <HojaImprimible titulo={`Constancia de cancelación ${c.codigo}${anulada ? ' · ANULADA' : ''}`} para={c.clienteNombre} empresa={datos} aviso={AVISO_DE_CONSTANCIA} vigencia={`Emitida el ${diaDeInstante(c.emitidaEn)}`}>
      <p className={anulada ? 'font-bold' : undefined}>{declaracionDeConstancia(c)}</p>
      <BloqueDeDatos titulo="Referencia" pares={[{ etiqueta: 'Cliente', valor: c.clienteNombre }, { etiqueta: 'Documento', valor: c.clienteDocumento }, { etiqueta: 'Cuenta', valor: c.deudaCodigo }, { etiqueta: 'Concepto', valor: c.concepto }]} />
      <TablaImprimible etiqueta="Pagos recibidos" columnas={[...COLUMNAS]} filas={filasDePagos(c)} totales={totalesDeConstancia(c)} />
      <p className="evitar-corte font-semibold">Total pagado, SON: {montoEnLetras(totalPagado(c))}</p>
      {cambios.length > 0 ? (
        <section className="evitar-corte" aria-label="Cambios del total">
          <p className="text-[8.5pt] font-semibold uppercase">Cambios del total acordado</p>
          {cambios.map((t, i) => <p key={`${i}-${t}`}>{t}</p>)}
        </section>
      ) : null}
      {anulada ? null : <div className="flex justify-end"><LineaDeFirma etiqueta="Firma y sello" detalle={empresa.razonSocial ?? undefined} /></div>}
    </HojaImprimible>
  );
}
