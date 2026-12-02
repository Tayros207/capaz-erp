import { Wrench } from 'lucide-react';
import type { MaquinaDeTallerDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { unir } from '../../../shared/ui/unir.ts';
import { resolverAccion } from '../acciones.ts';
import { reactivarMaquina } from './api.ts';
import { estadoDe } from './logica.ts';

const BORDE = { peligro: 'border-peligro/50', aviso: 'border-aviso/50', exito: 'border-borde', neutro: 'border-borde', info: 'border-borde' };

type Props = { m: MaquinaDeTallerDto; puedeEditar: boolean; alAnotar: () => void; alParar: () => void; alVer: () => void };

export function TarjetaDeMaquina({ m, puedeEditar, alAnotar, alParar, alVer }: Props) {
  const e = estadoDe(m);
  return (
    <li className={unir('flex flex-col gap-3 rounded-tarjeta border-2 bg-superficie p-4 shadow-sutil', BORDE[e.tono])}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-titulo text-lg font-semibold break-words text-texto">{m.nombre}</h2>
          {m.detalle ? <p className="text-sm break-words text-texto-suave">{m.detalle}</p> : null}
        </div>
        <Insignia tono={e.tono}>{e.insignia}</Insignia>
      </div>
      <p className="text-sm text-texto">{e.frase}</p>
      <div className="mt-auto flex flex-wrap gap-2">
        {puedeEditar ? <Boton variante="primario" onClick={alAnotar}><Wrench aria-hidden className="size-4" />Anotar lo que se hizo</Boton> : null}
        {puedeEditar ? (
          m.paradaDesde ? <Boton onClick={() => void resolverAccion(reactivarMaquina(m.id), 'Anotado: ya funciona.')}>Ya funciona</Boton> : <Boton onClick={alParar}>Se paró</Boton>
        ) : null}
        <Boton variante="fantasma" onClick={alVer}>Historial</Boton>
      </div>
    </li>
  );
}
