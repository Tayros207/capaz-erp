import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { formatearSoles, type ApunteDto } from '@capaz/shared';
import { MenuDeAcciones, type AccionDeMenu } from '../../shared/ui/datos/menu-de-acciones.tsx';
import { Insignia, type TonoDeInsignia } from '../../shared/ui/insignia.tsx';
import { unir } from '../../shared/ui/unir.ts';
import type { ClaseDeEvento, Evento } from './logica.ts';
import { ETIQUETA_DE_ENLACE, resumenDePasos, rutaDeEnlace } from './logica-apunte.ts';
import type { DestinoDeDia } from './logica-semana.ts';
import { origenDe, textoDeAtraso, type TarjetaDeTrabajo } from './logica-tarjetas.ts';

const TONO_DE_ORIGEN: Readonly<Record<ClaseDeEvento | 'apunte', TonoDeInsignia>> = { entrega: 'info', cobro: 'exito', pago: 'aviso', llamada: 'neutro', apunte: 'neutro' };

type Props = {
  tarjeta: TarjetaDeTrabajo;
  hoy: string;
  puedeEditar: boolean;
  /** A qué días se puede llevar un apunte desde el menú. */
  destinos: readonly DestinoDeDia[];
  alAbrir: (a: ApunteDto) => void;
  alAlternarHecho: (a: ApunteDto) => void;
  alMoverA: (a: ApunteDto, dia: string | null) => void;
  /** Subir o bajar dentro de su día; sin esto no se ofrece (p. ej. en «Sin fecha» sí, en «Hoy» no hace falta). */
  alOrdenar?: (a: ApunteDto, sentido: 'subir' | 'bajar') => void;
};

function TarjetaDelErp({ evento, hoy }: { evento: Evento; hoy: string }) {
  const atraso = evento.clase === 'entrega' ? textoDeAtraso(evento.dia, hoy) : '';
  return (
    <Link to={evento.ruta} className="flex min-w-0 flex-col gap-1 text-left hover:text-accion">
      <span className="flex flex-wrap items-center gap-1.5">
        <Insignia tono={TONO_DE_ORIGEN[evento.clase]}>{origenDe({ tipo: 'erp', clave: '', dia: evento.dia, evento })}</Insignia>
        {atraso ? <Insignia tono="peligro">{atraso}</Insignia> : null}
      </span>
      <span className="font-medium break-words text-texto">{evento.titulo}</span>
      {evento.detalle ? <span className="text-sm break-words text-texto-suave">{evento.detalle}</span> : null}
      {evento.montoCentimos !== null ? <span className="font-semibold whitespace-nowrap text-texto tabular-nums">{formatearSoles(evento.montoCentimos)}</span> : null}
    </Link>
  );
}

function CasillaDeHecho({ apunte, deshabilitada, alAlternar }: { apunte: ApunteDto; deshabilitada: boolean; alAlternar: () => void }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={apunte.hecho} disabled={deshabilitada} onClick={alAlternar}
      aria-label={apunte.hecho ? `Volver a abrir «${apunte.titulo}»` : `Marcar «${apunte.titulo}» como hecho`}
      className={unir('mt-0.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-control border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-60', apunte.hecho ? 'border-exito bg-exito text-texto-inverso' : 'border-borde-fuerte bg-superficie hover:border-accion')}
    >
      {apunte.hecho ? <Check aria-hidden className="size-5" /> : null}
    </button>
  );
}

function CuerpoDeApunte({ apunte, hoy }: { apunte: ApunteDto; hoy: string }) {
  const atraso = apunte.hecho ? '' : textoDeAtraso(apunte.dia, hoy);
  const pasos = resumenDePasos(apunte.pasos);
  return (
    <>
      <span className="flex flex-wrap items-center gap-1.5">
        <Insignia tono="neutro">Apunte</Insignia>
        {atraso ? <Insignia tono="peligro">{atraso}</Insignia> : null}
        {apunte.etiqueta ? <Insignia tono="info">{apunte.etiqueta}</Insignia> : null}
      </span>
      <span className={unir('font-medium break-words', apunte.hecho ? 'text-texto-suave line-through' : 'text-texto')}>{apunte.titulo}</span>
      {apunte.detalle ? <span className="line-clamp-2 text-sm break-words text-texto-suave">{apunte.detalle}</span> : null}
      {apunte.responsableNombre || pasos ? <span className="text-xs break-words text-texto-suave">{[apunte.responsableNombre, pasos].filter(Boolean).join(' · ')}</span> : null}
    </>
  );
}

function accionesDeApunte(a: ApunteDto, { destinos, alAbrir, alMoverA, alOrdenar }: Pick<Props, 'destinos' | 'alAbrir' | 'alMoverA' | 'alOrdenar'>): AccionDeMenu[] {
  return [
    { etiqueta: 'Abrir y editar', onSeleccionar: () => alAbrir(a) },
    ...destinos.map((d) => ({ etiqueta: `Mover a ${d.etiqueta}`, onSeleccionar: () => alMoverA(a, d.dia) })),
    ...(alOrdenar ? [{ etiqueta: 'Subir', onSeleccionar: () => alOrdenar(a, 'subir') }, { etiqueta: 'Bajar', onSeleccionar: () => alOrdenar(a, 'bajar') }] : []),
  ];
}

function TarjetaDeApunte({ apunte, hoy, puedeEditar, ...resto }: Props & { apunte: ApunteDto }) {
  const enlace = apunte.enlace;
  const ruta = enlace ? rutaDeEnlace(enlace) : null;
  return (
    <div className="flex items-start gap-2">
      <CasillaDeHecho apunte={apunte} deshabilitada={!puedeEditar} alAlternar={() => resto.alAlternarHecho(apunte)} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <button type="button" onClick={() => resto.alAbrir(apunte)} className="flex min-w-0 cursor-pointer flex-col gap-1 text-left"><CuerpoDeApunte apunte={apunte} hoy={hoy} /></button>
        {enlace && ruta ? <Link to={ruta} className="w-fit text-sm font-medium text-accion underline">Abrir {ETIQUETA_DE_ENLACE[enlace.tipo].toLowerCase()}</Link> : null}
      </div>
      {puedeEditar ? <MenuDeAcciones etiqueta={`Acciones de «${apunte.titulo}»`} acciones={accionesDeApunte(apunte, resto)} /> : null}
    </div>
  );
}

/** Una tarjeta del tablero: lo del ERP (se abre en su pantalla) o un apunte (se marca, se edita y se mueve ahí mismo). */
export function TarjetaDeTrabajoVista(props: Props) {
  const t = props.tarjeta;
  return t.tipo === 'erp' ? <TarjetaDelErp evento={t.evento} hoy={props.hoy} /> : <TarjetaDeApunte {...props} apunte={t.apunte} />;
}
