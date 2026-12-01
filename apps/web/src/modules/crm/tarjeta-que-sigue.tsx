import { useState } from 'react';
import { Link } from 'react-router';
import type { OportunidadDto } from '@capaz/shared';
import { puedeEscribirEn } from '../../shared/sesion/acceso.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { SiguientePaso } from '../../shared/ui/siguiente-paso.tsx';
import { ganarOportunidad, reabrirOportunidad } from './api.ts';
import { useEscribir } from './acciones.ts';
import { EscribirAlCliente } from './escribir-al-cliente.tsx';
import { queSigueDeVenta } from './que-sigue.ts';

const PRINCIPAL = 'inline-flex min-h-(--alto-control) items-center rounded-control bg-accion px-5 font-medium text-accion-texto hover:brightness-110';

type Props = { o: OportunidadDto; editar: boolean; alAnotar: () => void; alPerder: () => void };

/** Lo primero de la ficha: qué toca y los botones para hacerlo. */
export function QueSigueDeLaVenta({ o, editar, alAnotar, alPerder }: Props) {
  const escribir = useEscribir();
  const yo = useYo();
  const [ahora] = useState(() => new Date());
  const q = queSigueDeVenta(o, ahora);
  const pedido = o.estado === 'ganada' && !!yo && puedeEscribirEn(yo, 'ordenes');
  return (
    <SiguientePaso tono={q.tono} titulo={q.titulo} texto={q.texto}>
      {pedido ? <Link to={`/m/ordenes/nuevo?cliente=${o.clienteId}`} className={PRINCIPAL}>Anotar el pedido</Link> : null}
      {editar && o.estado === 'abierta' ? (
        <>
          <Boton variante="primario" onClick={alAnotar}>Anotar qué sigue</Boton>
          <EscribirAlCliente o={o} />
          <Boton onClick={() => void escribir(ganarOportunidad(o.id), '¡Venta ganada!')}>Ganada</Boton>
          <Boton variante="fantasma" onClick={alPerder}>Perdida</Boton>
        </>
      ) : null}
      {editar && o.estado !== 'abierta' ? <Boton onClick={() => void escribir(reabrirOportunidad(o.id), 'Venta reabierta.')}>Reabrir</Boton> : null}
    </SiguientePaso>
  );
}
