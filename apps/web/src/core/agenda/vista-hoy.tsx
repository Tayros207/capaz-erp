import { Boton } from '../../shared/ui/boton.tsx';
import { pasarLoNoTerminadoAManana, anotar } from './acciones-de-apuntes.ts';
import { manejadoresDeTarjetas } from './acciones-de-tarjetas.ts';
import { AltaRapida } from './alta-rapida.tsx';
import { ListaDeTarjetas } from './lista-de-tarjetas.tsx';
import { nombreDelDia } from './logica.ts';
import { destinosDeDia } from './logica-semana.ts';
import { vistaDeHoy, type TarjetaDeTrabajo } from './logica-tarjetas.ts';
import { TarjetaDeTrabajoVista } from './tarjeta-de-trabajo.tsx';
import type { ApunteDto } from '@capaz/shared';

type Props = { tarjetas: readonly TarjetaDeTrabajo[]; hoy: string; puedeEditar: boolean; soloMias: boolean; responsableDeAlta?: string; alAbrir: (a: ApunteDto) => void };

/** «Hoy»: lo atrasado, lo de hoy (ERP y apuntes) y la anotación rápida para hoy. */
export function VistaHoy({ tarjetas, hoy, puedeEditar, soloMias, responsableDeAlta, alAbrir }: Props) {
  const { atrasadas, deHoy } = vistaDeHoy(tarjetas, hoy);
  const manejadores = manejadoresDeTarjetas(tarjetas);
  const verTarjeta = (t: TarjetaDeTrabajo) => <TarjetaDeTrabajoVista tarjeta={t} hoy={hoy} puedeEditar={puedeEditar} destinos={destinosDeDia([], hoy, t.dia)} alAbrir={alAbrir} {...manejadores} />;
  return (
    <div className="flex flex-col gap-4">
      {puedeEditar ? <AltaRapida paraCuando="hoy" alCrear={(t) => anotar(t, hoy, responsableDeAlta)} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-titulo text-lg font-semibold text-texto first-letter:uppercase">{nombreDelDia(hoy)}</h2>
        {puedeEditar ? <Boton onClick={() => void pasarLoNoTerminadoAManana(soloMias)}>Pasar lo no terminado a mañana</Boton> : null}
      </div>
      <ListaDeTarjetas titulo="Atrasado" tono="peligro" tarjetas={atrasadas} tarjeta={verTarjeta} />
      <ListaDeTarjetas titulo="Hoy" tarjetas={deHoy} vacio={soloMias ? 'Nada tuyo para hoy.' : 'Nada para hoy todavía. Anota lo primero arriba.'} tarjeta={verTarjeta} />
    </div>
  );
}
