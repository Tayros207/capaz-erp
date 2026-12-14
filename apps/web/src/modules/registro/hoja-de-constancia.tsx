import type { ConstanciaDto } from '@capaz/shared';
import { BloqueDeDatos, HojaImprimible, LineaDeFirma, TablaImprimible, type DatosDeEmpresaImpresion } from '../../shared/impresion/hoja-imprimible.tsx';
import { normalizarEmpresa } from '../../shared/impresion/logica-impresion.ts';
import { AVISO_DE_CONSTANCIA, cambiosDelTotal, declaracionDeConstancia, diaDeInstante, filasDePagos, filasDelTrabajo, muestraPrecios, totalPagado, totalesDeConstancia, totalesDelTrabajo } from './constancia.ts';
import { montoEnLetras } from './monto-en-letras.ts';

// El documento de la constancia de cancelación. Solo dibuja lo que guardó el servidor: no consulta nada.

const COLUMNAS = [
  { clave: 'fecha', titulo: 'Fecha', sinCorte: true },
  { clave: 'codigo', titulo: 'Operación', sinCorte: true },
  { clave: 'medio', titulo: 'Medio de pago' },
  { clave: 'monto', titulo: 'Monto', formato: 'soles', ancho: '40mm' },
] as const;

const COLUMNAS_DEL_TRABAJO = [
  { clave: 'n', titulo: 'N.º', ancho: '10mm' },
  { clave: 'descripcion', titulo: 'Descripción', secundaria: 'ficha' },
  { clave: 'cantidad', titulo: 'Cantidad', alineacion: 'derecha', ancho: '30mm' },
] as const;

const COLUMNAS_DE_IMPORTES = [
  { clave: 'precio', titulo: 'P. unitario', alineacion: 'derecha', ancho: '28mm' },
  { clave: 'importe', titulo: 'Importe', alineacion: 'derecha', ancho: '28mm' },
] as const;

const Rotulo = ({ texto }: { texto: string }) => <p className="text-[8.5pt] font-semibold uppercase">{texto}</p>;

/** Qué se hizo y cuánto costó, línea por línea. */
function DetalleDelTrabajo({ c }: { c: ConstanciaDto }) {
  if (!c.trabajo) return null;
  return (
    <section aria-label="Detalle del trabajo" className="flex flex-col gap-1">
      <Rotulo texto="Detalle del trabajo" />
      <TablaImprimible etiqueta="Detalle del trabajo" columnas={[...COLUMNAS_DEL_TRABAJO, ...(muestraPrecios(c) ? COLUMNAS_DE_IMPORTES : [])]} filas={filasDelTrabajo(c)} totales={totalesDelTrabajo(c)} />
    </section>
  );
}

export function HojaDeConstancia({ c, datos }: { c: ConstanciaDto; datos?: Partial<DatosDeEmpresaImpresion> | null }) {
  const empresa = normalizarEmpresa(datos);
  const anulada = c.estado === 'anulada';
  const cambios = cambiosDelTotal(c);
  return (
    <HojaImprimible titulo={`Constancia de cancelación ${c.codigo}${anulada ? ' · ANULADA' : ''}`} para={c.clienteNombre} empresa={datos} aviso={AVISO_DE_CONSTANCIA} vigencia={`Emitida el ${diaDeInstante(c.emitidaEn)}`}>
      <p className={anulada ? 'font-bold' : undefined}>{declaracionDeConstancia(c)}</p>
      <BloqueDeDatos titulo="Referencia" pares={[{ etiqueta: 'Cliente', valor: c.clienteNombre }, { etiqueta: 'Documento', valor: c.clienteDocumento }, { etiqueta: 'Cuenta', valor: c.deudaCodigo }, { etiqueta: 'Concepto', valor: c.concepto }]} />
      <DetalleDelTrabajo c={c} />
      <section aria-label="Pagos recibidos" className="flex flex-col gap-1">
        {c.trabajo ? <Rotulo texto="Pagos recibidos" /> : null}
        <TablaImprimible etiqueta="Pagos recibidos" columnas={[...COLUMNAS]} filas={filasDePagos(c)} totales={totalesDeConstancia(c)} />
      </section>
      <p className="evitar-corte font-semibold">Total pagado, SON: {montoEnLetras(totalPagado(c))}</p>
      {cambios.length > 0 ? (
        <section className="evitar-corte" aria-label="Cambios del total">
          <Rotulo texto="Cambios del total acordado" />
          {cambios.map((t, i) => <p key={`${i}-${t}`}>{t}</p>)}
        </section>
      ) : null}
      {anulada ? null : <div className="flex justify-end"><LineaDeFirma etiqueta="Firma y sello" detalle={empresa.razonSocial ?? undefined} /></div>}
    </HojaImprimible>
  );
}
