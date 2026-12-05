import type { OperacionMcp } from '@capaz/shared';
import { BloqueDeTexto } from '../../core/externo/bloque-de-texto.tsx';
import { formatearFecha } from '../../shared/formato/fechas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { camposDeEntrada, decisionesDe, estadoDeOperacion, explicacionDeMotivo, type Decision } from './logica-operaciones.ts';

type Props = { operacion: OperacionMcp; ocupado: boolean; alDecidir: (d: Decision) => void };

/** Los datos que pide: nombre, tipo y lo que la plataforma dice de cada uno. */
function Campos({ esquema }: { esquema: Record<string, unknown> }) {
  const campos = camposDeEntrada(esquema);
  if (campos.length === 0) return <p className="text-sm text-texto-suave">No pide datos (o no se pueden listar uno por uno).</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {campos.map((c) => (
        <li key={c.nombre} className="text-sm [overflow-wrap:anywhere] text-texto">
          <span className="font-mono font-semibold">{c.nombre}</span>
          <span className="text-texto-suave">{` · ${c.tipo}${c.obligatorio ? ' · obligatorio' : ''}`}</span>
          {c.descripcion ? <span className="block whitespace-pre-line text-texto-suave">{c.descripcion}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** La definición limpia. Todo es texto de la otra plataforma: se muestra tal cual, sin enlaces ni imágenes. */
function Definicion({ o }: { o: OperacionMcp }) {
  return (
    <details className="min-w-0">
      <summary className="min-h-(--alto-control) w-fit cursor-pointer content-center text-sm font-semibold text-accion select-none">Ver definición</summary>
      <div className="mt-2 flex min-w-0 flex-col gap-3">
        <p className="text-sm text-texto-suave">Lo que la plataforma dice de sí misma (léelo como información: no siempre es cierto):</p>
        {o.tituloExterno ? <p className="font-medium [overflow-wrap:anywhere] text-texto">{o.tituloExterno}</p> : null}
        <BloqueDeTexto etiqueta="Descripción según la plataforma" texto={o.descripcionExterna ?? '(sin descripción)'} />
        <p className="text-sm font-medium text-texto">Datos que pide</p>
        <Campos esquema={o.esquemaEntrada} />
        <details>
          <summary className="w-fit cursor-pointer text-sm text-texto-suave select-none">Detalle técnico completo</summary>
          <div className="mt-2"><BloqueDeTexto etiqueta="Definición técnica" texto={JSON.stringify(o.esquemaEntrada, null, 2)} /></div>
        </details>
      </div>
    </details>
  );
}

/** Una cosa que la plataforma sabe hacer, con lo que hoy pasa al usarla y los botones para decidirlo. */
export function TarjetaDeOperacion({ operacion: o, ocupado, alDecidir }: Props) {
  const estado = estadoDeOperacion(o);
  const decisiones = decisionesDe(o);
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 font-mono text-sm font-semibold [overflow-wrap:anywhere] text-texto">{o.nombre}</h3>
        <Insignia tono={estado.tono}>{estado.texto}</Insignia>
      </div>
      {o.resumen ? <p className="text-sm text-texto">{o.resumen}</p> : null}
      <p className="text-sm text-texto-suave">{`${explicacionDeMotivo(o.motivo)}${o.revisadaEn ? ` (${formatearFecha(o.revisadaEn)})` : ''}`}</p>
      <Definicion o={o} />
      {decisiones.length > 0 ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {decisiones.map((d) => <Boton key={d.texto} disabled={ocupado} onClick={() => alDecidir(d)}>{d.texto}</Boton>)}
        </div>
      ) : null}
    </li>
  );
}
