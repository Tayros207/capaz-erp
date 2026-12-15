import { ArrowDown, ArrowUp } from 'lucide-react';
import type { EtapaDePedidoDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { archivarConAviso, ponerEtapaEnLugar } from './acciones-etapas.ts';
import { lugarAlMover, sePuedeArchivar, type GrupoDeEtapas } from './logica-etapas.ts';

type Props = {
  grupo: GrupoDeEtapas;
  hayLugar: boolean;
  alCrear: () => void;
  alRenombrar: (etapa: EtapaDePedidoDto) => void;
};

function FilaDeEtapa({ etapa, grupo, alRenombrar }: { etapa: EtapaDePedidoDto; grupo: GrupoDeEtapas; alRenombrar: () => void }) {
  const arriba = lugarAlMover(grupo, etapa.id, 'subir');
  const abajo = lugarAlMover(grupo, etapa.id, 'bajar');
  const archivable = sePuedeArchivar(grupo);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="min-w-0 flex-1 font-medium break-words text-texto">{etapa.nombre}</span>
      <span className="flex flex-wrap items-center gap-1">
        <Boton variante="fantasma" aria-label={`Subir «${etapa.nombre}»`} title="Subir" disabled={arriba === null} onClick={() => arriba !== null && void ponerEtapaEnLugar(etapa.id, arriba)}><ArrowUp aria-hidden className="size-4" /></Boton>
        <Boton variante="fantasma" aria-label={`Bajar «${etapa.nombre}»`} title="Bajar" disabled={abajo === null} onClick={() => abajo !== null && void ponerEtapaEnLugar(etapa.id, abajo)}><ArrowDown aria-hidden className="size-4" /></Boton>
        <Boton variante="fantasma" onClick={alRenombrar} aria-label={`Renombrar «${etapa.nombre}»`}>Renombrar</Boton>
        <Boton variante="fantasma" disabled={!archivable} title={archivable ? undefined : 'Es la única etapa de este estado: crea otra antes de archivarla.'} aria-label={`Archivar «${etapa.nombre}»`} onClick={() => void archivarConAviso(etapa, grupo)}>Archivar</Boton>
      </span>
    </li>
  );
}

/** Las etapas de un estado: en orden, con subir, bajar, renombrar y archivar, y «Agregar etapa» al final. */
export function GrupoDeEtapasDeEstado({ grupo, hayLugar, alCrear, alRenombrar }: Props) {
  return (
    <section aria-label={`Etapas de «${grupo.titulo}»`} className="flex flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <header>
        <h2 className="font-titulo text-base font-semibold text-texto">{grupo.titulo}</h2>
        <p className="text-sm text-texto-suave">{grupo.descripcion}</p>
      </header>
      {grupo.etapas.length === 0 ? <p className="text-sm text-aviso">Este estado no tiene etapas: los pedidos no se verían en el tablero.</p> : null}
      <ul className="flex list-none flex-col divide-y divide-borde p-0">
        {grupo.etapas.map((e) => <FilaDeEtapa key={e.id} etapa={e} grupo={grupo} alRenombrar={() => alRenombrar(e)} />)}
      </ul>
      <div>
        <Boton icono="mas" disabled={!hayLugar} title={hayLugar ? undefined : 'Ya hay demasiadas etapas activas: archiva alguna.'} onClick={alCrear}>Agregar etapa</Boton>
      </div>
    </section>
  );
}
