import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { formatearSoles, type ComprobanteDto, type MovimientoDeInsumoDto, type PagoDeCompraDto } from '@capaz/shared';
import { formatearCantidad } from '../../../../shared/formato/milesimas.ts';
import { puedeEscribirEn } from '../../../../shared/sesion/acceso.ts';
import { puede } from '../../../../shared/sesion/sesion.ts';
import { useYo } from '../../../../shared/sesion/use-yo.ts';
import { Boton } from '../../../../shared/ui/boton.tsx';
import { Esqueleto } from '../../../../shared/ui/esqueleto.tsx';
import { Insignia, type TonoDeInsignia } from '../../../../shared/ui/insignia.tsx';
import { formatearDia } from '../../logica.ts';
import { usePuedeEditar } from '../../use-registro.ts';
import { enlaceDeFactura } from '../logica.ts';
import { useEnlacesDeLaCompra } from './api-de-la-compra.ts';
import { FormularioDeEntrada } from './formulario-de-entrada.tsx';
import { FormularioDePagoDeCompra } from './formulario-de-pago.tsx';
import { diferenciaDelPago, estadoDeLaCompra, lugarDeLaCompra, textoDeEntrada, type EstadoDeLaCompra } from './logica-de-la-compra.ts';

// Lo que completa una compra: su entrada al almacén y su pago. Muestra lo que ya está y ofrece lo que falta.

const ENLACE = 'font-medium text-accion underline';
const ALMACEN: Record<EstadoDeLaCompra['almacen'], { tono: TonoDeInsignia; texto: string } | null> = {
  completo: { tono: 'exito', texto: 'En el almacén' }, falta: { tono: 'aviso', texto: 'Sin entrada' }, sin_acceso: { tono: 'neutro', texto: 'Sin acceso' }, no_aplica: null,
};
const PAGO: Record<EstadoDeLaCompra['pago'], { tono: TonoDeInsignia; texto: string }> = {
  pagado: { tono: 'exito', texto: 'Pagada' }, por_pagar: { tono: 'aviso', texto: 'Por pagar' }, falta: { tono: 'aviso', texto: 'Sin pago anotado' },
};

function Bloque({ titulo, estado, children }: { titulo: string; estado: { tono: TonoDeInsignia; texto: string }; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-control border border-borde p-3">
      <h4 className="m-0 flex flex-wrap items-center gap-2 text-sm font-semibold text-texto">{titulo} <Insignia tono={estado.tono}>{estado.texto}</Insignia></h4>
      {children}
    </section>
  );
}

export type PropsDeVista = {
  comprobante: ComprobanteDto;
  estado: EstadoDeLaCompra;
  entradas: readonly MovimientoDeInsumoDto[];
  pago: PagoDeCompraDto | null;
  puedeDarEntrada: boolean;
  puedePagar: boolean;
  alAbrir: (que: 'entrada' | 'pago') => void;
  /** El formulario abierto dentro de su bloque, si hay uno. */
  abierto?: { que: 'entrada' | 'pago'; formulario: ReactNode } | null;
};

function BloqueDeAlmacen({ estado, entradas, puedeDarEntrada, alAbrir, abierto }: PropsDeVista) {
  const marca = ALMACEN[estado.almacen];
  if (!marca) return null;
  return (
    <Bloque titulo="¿Qué entró al almacén?" estado={marca}>
      {estado.almacen === 'completo' ? <ul className="m-0 list-none p-0 text-sm text-texto-suave">{entradas.map((m) => <li key={m.id}><Link to={`/m/insumos/articulos/${m.articuloId}`} className={ENLACE}>{textoDeEntrada(m, formatearCantidad)}</Link></li>)}</ul> : null}
      {estado.almacen === 'sin_acceso' ? <p className="text-sm text-texto-suave">No tienes acceso a Inventario: pide a quien lo lleva que dé la entrada.</p> : null}
      {estado.almacen === 'falta' && abierto?.que === 'entrada' ? abierto.formulario : null}
      {estado.almacen === 'falta' && abierto?.que !== 'entrada' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-texto-suave">
          <span>Si fue un servicio o un gasto, no hace falta.</span>
          {puedeDarEntrada ? <Boton variante="secundario" onClick={() => alAbrir('entrada')}>Dar entrada</Boton> : null}
        </div>
      ) : null}
    </Bloque>
  );
}

function BloqueDePago({ comprobante, estado, pago, puedePagar, alAbrir, abierto }: PropsDeVista) {
  const diferencia = diferenciaDelPago(comprobante, pago);
  return (
    <Bloque titulo="¿Cómo se pagó?" estado={PAGO[estado.pago]}>
      {pago?.clase === 'egreso' ? <p className="text-sm text-texto-suave">Al contado, {formatearSoles(pago.montoCentimos)} el {formatearDia(pago.fecha)} · <Link to={`/m/registro/movimientos/${pago.id}`} className={ENLACE}>{pago.codigo}</Link></p> : null}
      {pago?.clase === 'deuda' ? <p className="text-sm text-texto-suave">{pago.saldoCentimos > 0 ? `Falta pagar ${formatearSoles(pago.saldoCentimos)}${pago.venceEn ? `, vence el ${formatearDia(pago.venceEn)}` : ''}` : `Al crédito, ya pagada (${formatearSoles(pago.pagadoCentimos)})`} · <Link to={`/m/registro/deudas/${pago.id}`} className={ENLACE}>{pago.codigo}</Link></p> : null}
      {diferencia ? <p role="status" className="text-sm text-aviso">{diferencia}</p> : null}
      {!pago && abierto?.que === 'pago' ? abierto.formulario : null}
      {!pago && abierto?.que !== 'pago' && puedePagar ? <div className="flex justify-end"><Boton variante="secundario" onClick={() => alAbrir('pago')}>Anotar el pago</Boton></div> : null}
    </Bloque>
  );
}

/** Lo que se ve, sin lecturas: así se prueba en sus tres estados. */
export function VistaDeLaCompra(p: PropsDeVista) {
  return <div className="mt-2 flex flex-col gap-2"><BloqueDeAlmacen {...p} /><BloqueDePago {...p} /></div>;
}

export function FichaDeLaCompra({ comprobante }: { comprobante: ComprobanteDto }) {
  const yo = useYo();
  const puedePagar = usePuedeEditar();
  const [que, setQue] = useState<'entrada' | 'pago' | null>(null);
  const e = useEnlacesDeLaCompra(comprobante);
  if (e.cargando) return <div aria-busy="true" aria-label="Cargando el almacén y el pago" className="mt-2"><Esqueleto className="h-20" /></div>;
  if (e.pago.isError || e.entradas.isError) return <p role="alert" className="mt-2 text-sm text-peligro">No se pudo leer el almacén y el pago de esta compra: no los anotes de nuevo hasta verlos. <button type="button" className={ENLACE} onClick={() => { void e.pago.refetch(); void e.entradas.refetch(); }}>Reintentar</button></p>;
  const lugar = lugarDeLaCompra(comprobante, e.factura.data);
  const pago = e.pago.data?.pago ?? null;
  const entradas = e.entradas.data ?? [];
  if (lugar.clase === 'orden') return <p className="mt-2 text-sm text-texto-suave">Es la compra de la orden <Link to={enlaceDeFactura(lugar.factura)} className={ENLACE}>{lugar.factura.ordenCodigo}</Link>: su entrada al almacén y su pago se llevan en la recepción de esa orden, no aquí.</p>;
  if (lugar.clase === 'compras') return <p className="mt-2 text-sm text-texto-suave">Viene de un documento de Compras: quien tiene acceso a Compras puede ver si ya entró al almacén y si se pagó.</p>;
  const cerrar = () => setQue(null);
  const formulario = que === 'entrada' ? <FormularioDeEntrada comprobante={comprobante} alCerrar={cerrar} /> : <FormularioDePagoDeCompra comprobante={comprobante} alCerrar={cerrar} />;
  return (
    <VistaDeLaCompra
      comprobante={comprobante} estado={estadoDeLaCompra({ entradas, inventario: e.inventario, pago })} entradas={entradas} pago={pago}
      puedeDarEntrada={!!yo && puedeEscribirEn(yo, 'insumos') && puede(yo, 'insumos:editar')} puedePagar={puedePagar} alAbrir={setQue} abierto={que ? { que, formulario } : null}
    />
  );
}
