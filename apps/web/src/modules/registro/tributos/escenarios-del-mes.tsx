import { formatearSoles, type EscenarioDto } from '@capaz/shared';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { unir } from '../../../shared/ui/unir.ts';
import { TONO_DE_CONFIANZA } from './logica-de-analisis.ts';

const AYUDA: Record<EscenarioDto['clave'], string> = {
  anotado: 'Solo tus comprobantes: es lo que hoy se podría declarar.',
  facturando_todo: 'Suma los pedidos del mes que no tienen comprobante.',
  proyeccion: 'Suma además lo que falta vender hasta fin de mes.',
};

function Detalle({ titulo, lineas }: { titulo: string; lineas: readonly string[] }) {
  if (lineas.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-xs font-semibold tracking-wide text-texto-suave uppercase">{titulo}</h4>
      <ul className="m-0 flex list-disc flex-col gap-0.5 pl-4 text-sm text-texto">{lineas.map((l) => <li key={l} className="break-words">{l}</li>)}</ul>
    </div>
  );
}

function Tarjeta({ x }: { x: EscenarioDto }) {
  const proyecta = x.rotulo === 'Proyección';
  return (
    <li className={unir('flex min-w-0 flex-col gap-3 rounded-tarjeta border bg-superficie p-4 shadow-tarjeta', proyecta ? 'border-dashed border-borde-fuerte' : 'border-borde')}>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Insignia tono={proyecta ? 'info' : 'aviso'}>{x.rotulo}</Insignia>
          {x.confianza ? <Insignia tono={TONO_DE_CONFIANZA[x.confianza.nivel]}>Confianza {x.confianza.nivel}</Insignia> : null}
        </div>
        <h3 className="font-titulo font-semibold text-texto">{x.nombre}</h3>
        <p className="text-sm text-texto-suave">{AYUDA[x.clave]}</p>
      </div>
      {x.cifra ? (
        <div className="flex flex-col gap-1">
          <p className="font-titulo text-2xl font-semibold tracking-tight break-words text-texto">{formatearSoles(x.cifra.totalAPagarCentimos)}</p>
          <p className="text-sm text-texto-suave">IGV {formatearSoles(x.cifra.igvPorPagarCentimos)} · Renta {formatearSoles(x.cifra.pagoACuentaCentimos)}</p>
          <p className="text-sm text-texto-suave">Sobre {formatearSoles(x.cifra.ingresosNetosCentimos)} vendidos sin IGV</p>
        </div>
      ) : (
        <div className="flex flex-col gap-1"><p className="font-semibold text-texto">Sin cifra</p><p className="text-sm break-words text-texto-suave">{x.motivo}</p></div>
      )}
      <Detalle titulo="De qué sale" lineas={x.base} />
      {x.confianza ? <p className="text-sm text-texto-suave">{x.confianza.porQue}</p> : null}
      <Detalle titulo="Ojo con esto" lineas={x.avisos} />
    </li>
  );
}

/** Tres respuestas, una al lado de la otra: lo declarable con borde lleno; lo que es proyección, con borde cortado y su rótulo. */
export function EscenariosDelMes({ escenarios }: { escenarios: readonly EscenarioDto[] }) {
  return (
    <section aria-labelledby="tributos-escenarios" className="flex flex-col gap-3">
      <h2 id="tributos-escenarios" className="font-titulo text-lg font-semibold text-texto">Tres escenarios</h2>
      <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-3">{escenarios.map((x) => <Tarjeta key={x.clave} x={x} />)}</ul>
    </section>
  );
}
