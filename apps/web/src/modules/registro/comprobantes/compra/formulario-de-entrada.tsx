import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { formatearSoles, totalEnSoles, type ComprobanteDto } from '@capaz/shared';
import { llamar } from '../../../../shared/api/herramientas.ts';
import { milesimasATexto } from '../../../../shared/formato/milesimas.ts';
import { Boton } from '../../../../shared/ui/boton.tsx';
import { CampoCantidad } from '../../../../shared/ui/campo-cantidad.tsx';
import { CampoMonto } from '../../../../shared/ui/campo-monto.tsx';
import { notificar } from '../../../../shared/ui/notificar.ts';
import { SelectorDeRegistro } from '../../../../shared/ui/selector-de-registro.tsx';
import { mensajeDeRechazo } from '../../logica.ts';
import { buscarArticulos, refrescarCompra, useOrdenesRecibidas, type OpcionDeArticulo } from './api-de-la-compra.ts';
import { argumentosDeEntrada, avisoDeCostos, costosDeEntrada, erroresDeEntrada, filaDeEntradaVacia, type ErroresDeEntrada, type FilaDeEntrada } from './logica-de-la-compra.ts';

// «¿Qué entró al almacén?»: artículo, cantidad y lo que costó. El costo por unidad sale del total del comprobante.

type PropsDeFila = { fila: FilaDeEntrada; errores: ErroresDeEntrada; costo: number | null; sola: boolean; alCambiar: (c: Partial<FilaDeEntrada>) => void; alQuitar: () => void };

function Fila({ fila, errores, costo, sola, alCambiar, alQuitar }: PropsDeFila) {
  return (
    <li className="flex flex-col gap-3 rounded-control border border-borde p-3">
      <SelectorDeRegistro
        etiqueta="Qué entró" valor={fila.articulo} buscar={buscarArticulos} buscarSinTexto={() => buscarArticulos('')} error={errores.articulo} placeholder="Ej: papel bond A4"
        textoSinResultados="No está en tu inventario: agrégalo primero en Inventario." alCambiar={(a) => alCambiar({ articulo: a, unidad: (a as OpcionDeArticulo | null)?.unidad ?? '' })}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoCantidad etiqueta="Cuánto entró" valor={fila.cantidad} unidad={fila.unidad || undefined} error={errores.cantidad} alCambiar={(cantidad) => alCambiar({ cantidad })} />
        <CampoMonto etiqueta={sola ? 'Cuánto costó (opcional)' : 'Cuánto costó'} valor={fila.importe} ayuda={sola ? 'Vacío: todo el comprobante.' : 'Con su IGV, como en el papel.'} alCambiar={(importe) => alCambiar({ importe })} />
      </div>
      <div className="flex items-center justify-between gap-2 text-sm text-texto-suave">
        <span role="status">{costo === null ? '' : `Costo: S/ ${milesimasATexto(costo)} por ${fila.unidad || 'unidad'}`}</span>
        {sola ? null : <Boton variante="fantasma" icono="borrar" onClick={alQuitar}>Quitar</Boton>}
      </div>
    </li>
  );
}

/** Si a este proveedor ya se le recibió una orden, puede ser la misma compra: su entrada ya está. */
function AvisoDeOrdenRecibida({ proveedorId }: { proveedorId: string | null }) {
  const ordenes = useOrdenesRecibidas(proveedorId).data ?? [];
  if (ordenes.length === 0) return null;
  return (
    <p role="status" className="rounded-control border border-aviso/25 bg-aviso/10 p-2 text-sm text-aviso">
      A este proveedor ya le recibiste {ordenes.slice(0, 3).map((o, i) => <span key={o.id}>{i > 0 ? ', ' : ''}<Link to={`/m/compras/${o.id}`} className="font-medium underline">{o.codigo}</Link></span>)}.
      {' '}Si es esta misma compra, no le des entrada otra vez: su almacén y su pago se llevan en la orden.
    </p>
  );
}

export function FormularioDeEntrada({ comprobante, alCerrar }: { comprobante: ComprobanteDto; alCerrar: () => void }) {
  const [filas, setFilas] = useState<FilaDeEntrada[]>([filaDeEntradaVacia(1)]);
  const siguiente = useRef(2);
  const [errores, setErrores] = useState<ReadonlyMap<number, ErroresDeEntrada>>(new Map());
  const [fallo, setFallo] = useState<string>();
  const [guardando, setGuardando] = useState(false);
  const total = totalEnSoles(comprobante);
  const costos = new Map(costosDeEntrada(filas, total).map((c) => [c.id, c.costo]));
  const aviso = avisoDeCostos(filas, total);
  const cambiar = (id: number, c: Partial<FilaDeEntrada>) => setFilas((prev) => prev.map((f) => (f.id === id ? { ...f, ...c } : f)));

  async function guardar() {
    const e = erroresDeEntrada(filas);
    setErrores(e);
    if (e.size > 0) return;
    setGuardando(true);
    setFallo(undefined);
    const r = await llamar('existencias_recibir', argumentosDeEntrada(comprobante, filas));
    setGuardando(false);
    if (r.ok && 'datos' in r) {
      notificar(r.datos.repetida ? 'Esta compra ya había entrado al almacén: no se sumó otra vez.' : 'Entró al almacén.', r.datos.repetida ? 'info' : 'exito');
      await refrescarCompra();
      alCerrar();
    } else if ('error' in r) setFallo(mensajeDeRechazo(r.error.codigo, r.error.mensaje));
  }

  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <AvisoDeOrdenRecibida proveedorId={comprobante.contactoId} />
      <p className="text-sm text-texto-suave">{total === null ? 'El comprobante no está en soles.' : `El comprobante es de ${formatearSoles(total)}, con IGV.`} Solo anota lo que se guarda: un servicio o un gasto no entra al almacén.</p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {filas.map((f) => <Fila key={f.id} fila={f} errores={errores.get(f.id) ?? {}} costo={costos.get(f.id) ?? null} sola={filas.length === 1} alCambiar={(c) => cambiar(f.id, c)} alQuitar={() => setFilas((prev) => prev.filter((x) => x.id !== f.id))} />)}
      </ul>
      {aviso ? <p role="status" className="text-sm text-aviso">{aviso}</p> : null}
      {fallo ? <p role="alert" className="text-sm font-medium text-peligro">{fallo}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Boton variante="fantasma" icono="mas" onClick={() => setFilas((prev) => [...prev, filaDeEntradaVacia(siguiente.current++)])}>Otra cosa</Boton>
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>Dar entrada</Boton>
      </div>
    </form>
  );
}
