import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatearSoles } from '@capaz/shared';
import { ZONA_POR_DEFECTO } from '../../shared/formato/fechas.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { unir } from '../../shared/ui/unir.ts';
import { Calendario } from './calendario.tsx';
import { NavegacionDeAgenda } from './navegacion-de-agenda.tsx';
import { areasDeLaAgenda, cargarAgenda } from './consultas.ts';
import { CLASES, moverMes, nombreDelDia, nombreDelMes, porDia, semanasDe, type ClaseDeEvento, type Evento } from './logica.ts';

const hoyEnLaEmpresa = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_POR_DEFECTO }).format(new Date());

const ATRASADOS_A_LA_VISTA = 8;

function ListaDeEventos({ eventos }: { eventos: Evento[] }) {
  return (
    <ul className="flex list-none flex-col divide-y divide-borde p-0">
      {eventos.map((e) => (
        <li key={`${e.clase}-${e.id}`}>
          <Link to={e.ruta} className="flex min-h-(--alto-control) items-center gap-3 py-2 hover:text-accion">
            <span aria-hidden="true" className={unir('size-3 shrink-0 rounded-full', CLASES.find((c) => c.clase === e.clase)!.punto)} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium break-words">{e.titulo}</span>
              <span className="text-sm break-words text-texto-suave">{e.detalle}</span>
            </span>
            {e.montoCentimos !== null ? <span className="font-semibold whitespace-nowrap tabular-nums">{formatearSoles(e.montoCentimos)}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function DelDia({ dia, eventos, atrasados }: { dia: string; eventos: Evento[]; atrasados: Evento[] }) {
  return (
    <section aria-live="polite" className="flex flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h2 className="font-titulo text-lg font-semibold text-texto first-letter:uppercase">{nombreDelDia(dia)}</h2>
      {eventos.length === 0 ? <p className="text-sm text-texto-suave">Nada anotado para este día.</p> : <ListaDeEventos eventos={eventos} />}
      {atrasados.length > 0 ? (
        <div className="flex flex-col gap-1 border-t border-borde pt-3">
          <h3 className="text-sm font-semibold text-peligro">Atrasado de días anteriores ({atrasados.length})</h3>
          <ListaDeEventos eventos={atrasados.slice(0, ATRASADOS_A_LA_VISTA)} />
          {atrasados.length > ATRASADOS_A_LA_VISTA ? <Link to="/inicio" className="w-fit text-sm font-medium text-accion underline">Hay {atrasados.length - ATRASADOS_A_LA_VISTA} más: verlos en Inicio</Link> : null}
        </div>
      ) : null}
    </section>
  );
}

/** El calendario del mes (vista «Mes» de la agenda): entregas, cobros, pagos y llamadas en un solo sitio. */
export function PantallaAgenda() {
  const yo = useYo();
  const [hoy] = useState(hoyEnLaEmpresa);
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [elegido, setElegido] = useState(hoy);
  const [ocultas, setOcultas] = useState<ReadonlySet<ClaseDeEvento>>(new Set());
  const semanas = semanasDe(mes);
  const [desde, hasta] = [semanas[0]![0]!, semanas.at(-1)![6]!];
  const areas = yo ? areasDeLaAgenda(yo) : { ordenes: false, registro: false, crm: false };
  const q = useQuery({ queryKey: ['agenda', desde, hasta, hoy, areas], queryFn: () => cargarAgenda(areas, desde, hasta, hoy), enabled: !!yo, staleTime: 30_000 });
  const eventos = porDia((q.data?.eventos ?? []).filter((e) => !ocultas.has(e.clase)));
  const atrasados = (q.data?.atrasados ?? []).filter((e) => !ocultas.has(e.clase));
  const irA = (nuevo: string) => { setMes(nuevo); setElegido(nuevo === hoy.slice(0, 7) ? hoy : `${nuevo}-01`); };
  const alternar = (c: ClaseDeEvento) => setOcultas((o) => { const n = new Set(o); if (!n.delete(c)) n.add(c); return n; });
  const visibles = CLASES.filter((c) => (c.clase === 'entrega' ? areas.ordenes : c.clase === 'llamada' ? areas.crm : areas.registro));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <EncabezadoDePagina titulo="Agenda" />
      <NavegacionDeAgenda />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Boton aria-label="Mes anterior" onClick={() => irA(moverMes(mes, -1))}><ChevronLeft aria-hidden className="size-4" /></Boton>
          <h2 aria-live="polite" className="min-w-40 text-center font-titulo text-lg font-semibold">{nombreDelMes(mes)}</h2>
          <Boton aria-label="Mes siguiente" onClick={() => irA(moverMes(mes, 1))}><ChevronRight aria-hidden className="size-4" /></Boton>
          <Boton onClick={() => irA(hoy.slice(0, 7))}>Hoy</Boton>
        </div>
        <div role="group" aria-label="Qué mostrar" className="flex flex-wrap gap-2">
          {visibles.map((c) => (
            <button key={c.clase} type="button" aria-pressed={!ocultas.has(c.clase)} onClick={() => alternar(c.clase)}
              className={unir('inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-borde bg-superficie px-3 text-sm font-medium', ocultas.has(c.clase) && 'text-texto-suave line-through opacity-60')}>
              <span aria-hidden="true" className={unir('size-2.5 rounded-full', c.punto)} />{c.texto}
            </button>
          ))}
        </div>
      </div>
      {q.data && q.data.sinCargar.length > 0 ? <p role="alert" className="text-sm text-aviso">No pudimos cargar {q.data.sinCargar.join(' ni ')}.</p> : null}
      {q.data?.hayMas ? <p role="status" className="text-sm text-texto-suave">Hay más de lo que cabe aquí: puede faltar algo. Míralo completo en cada módulo.</p> : null}
      <Calendario semanas={semanas} mes={mes} hoy={hoy} elegido={elegido} eventos={eventos} alElegir={setElegido} />
      <DelDia dia={elegido} eventos={eventos.get(elegido) ?? []} atrasados={elegido === hoy ? atrasados : []} />
    </div>
  );
}
