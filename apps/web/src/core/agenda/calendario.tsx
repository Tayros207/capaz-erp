import { unir } from '../../shared/ui/unir.ts';
import { CLASES, nombreDelDia, type Evento } from './logica.ts';

const PUNTO = Object.fromEntries(CLASES.map((c) => [c.clase, c.punto]));

type Props = { semanas: string[][]; mes: string; hoy: string; elegido: string; eventos: ReadonlyMap<string, Evento[]>; alElegir: (dia: string) => void };

function Dia({ dia, mes, hoy, elegido, eventos, alElegir }: Omit<Props, 'semanas' | 'eventos'> & { dia: string; eventos: Evento[] }) {
  const fuera = !dia.startsWith(mes);
  return (
    <button type="button" onClick={() => alElegir(dia)} aria-pressed={dia === elegido} aria-label={`${nombreDelDia(dia)}: ${eventos.length === 0 ? 'nada' : eventos.length === 1 ? '1 cosa' : `${eventos.length} cosas`}`}
      className={unir('flex min-h-14 min-w-0 cursor-pointer flex-col items-stretch gap-1 p-1 text-left hover:bg-superficie-alta sm:min-h-24 sm:p-1.5', fuera ? 'bg-superficie-alta' : 'bg-superficie', dia === elegido && 'ring-2 ring-accion ring-inset')}>
      <span className={unir('grid size-6 place-items-center self-start rounded-full text-sm tabular-nums', dia === hoy ? 'bg-accion font-semibold text-accion-texto' : fuera ? 'text-texto-suave' : 'text-texto')}>{Number(dia.slice(8))}</span>
      {/* En pantalla ancha se lee qué es; en el celular, un punto por cosa. */}
      <span className="flex flex-wrap gap-1 sm:hidden">{eventos.slice(0, 4).map((e) => <span key={e.id} className={unir('size-2 rounded-full', PUNTO[e.clase])} />)}</span>
      <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
        {eventos.slice(0, 3).map((e) => (
          <span key={e.id} className="flex min-w-0 items-center gap-1 text-xs text-texto">
            <span className={unir('size-2 shrink-0 rounded-full', PUNTO[e.clase])} />
            <span className="truncate">{e.titulo}</span>
          </span>
        ))}
        {eventos.length > 3 ? <span className="text-xs text-texto-suave">y {eventos.length - 3} más</span> : null}
      </span>
    </button>
  );
}

/** El mes en cuadrícula, de lunes a domingo. Las líneas entre días son el fondo que asoma por la separación. */
export function Calendario({ semanas, eventos, ...resto }: Props) {
  return (
    <div className="grid grid-cols-7 gap-px overflow-hidden rounded-tarjeta border border-borde bg-borde">
      {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => <span key={d} aria-hidden="true" className="bg-superficie py-1 text-center text-xs font-medium text-texto-suave">{d}</span>)}
      {semanas.flat().map((dia) => <Dia key={dia} dia={dia} eventos={eventos.get(dia) ?? []} {...resto} />)}
    </div>
  );
}
