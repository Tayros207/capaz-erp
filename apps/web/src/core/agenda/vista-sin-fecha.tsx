import type { ApunteDto } from '@capaz/shared';
import { anotar } from './acciones-de-apuntes.ts';
import { manejadoresDeTarjetas } from './acciones-de-tarjetas.ts';
import { AltaRapida } from './alta-rapida.tsx';
import { ListaDeTarjetas } from './lista-de-tarjetas.tsx';
import { destinosDeDia } from './logica-semana.ts';
import { ordenarDelDia, type TarjetaDeTrabajo } from './logica-tarjetas.ts';
import { TarjetaDeTrabajoVista } from './tarjeta-de-trabajo.tsx';

type Props = { tarjetas: readonly TarjetaDeTrabajo[]; hoy: string; puedeEditar: boolean; soloMias: boolean; responsableDeAlta?: string; alAbrir: (a: ApunteDto) => void };

/** «Sin fecha»: los apuntes que todavía no tienen día; se llevan a uno desde su menú. */
export function VistaSinFecha({ tarjetas, hoy, puedeEditar, soloMias, responsableDeAlta, alAbrir }: Props) {
  const manejadores = manejadoresDeTarjetas(tarjetas);
  const destinos = destinosDeDia([], hoy, null);
  const lista = ordenarDelDia(tarjetas.filter((t) => t.tipo === 'apunte' && t.dia === null));
  return (
    <div className="flex flex-col gap-4">
      {puedeEditar ? <AltaRapida paraCuando="más adelante, sin fecha" alCrear={(t) => anotar(t, null, responsableDeAlta)} /> : null}
      <ListaDeTarjetas
        titulo="Sin fecha" tarjetas={lista} vacio={soloMias ? 'Ningún apunte tuyo sin fecha.' : 'No hay apuntes sin fecha. Lo que anotes sin día aparecerá aquí.'}
        tarjeta={(t) => <TarjetaDeTrabajoVista tarjeta={t} hoy={hoy} puedeEditar={puedeEditar} destinos={destinos} alAbrir={alAbrir} {...manejadores} />}
      />
    </div>
  );
}
