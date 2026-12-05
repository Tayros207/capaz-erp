import { Link } from 'react-router';
import type { EntradaDe, ServidorMcp } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';

type Props = {
  servidor: ServidorMcp;
  ocupado: boolean;
  alActivar: (catalogo: string) => void;
  alCambiar: (cambio: EntradaDe<'mcp_servidor_editar'>) => void;
};

function SinActivar({ servidor, ocupado, alActivar }: Omit<Props, 'alCambiar'>) {
  return (
    <>
      <p className="text-sm text-texto">Está en la lista revisada de Capaz. Al activarla, cada persona podrá conectar su propia cuenta.</p>
      <Boton variante="primario" className="self-start" disabled={ocupado} onClick={() => servidor.catalogo && alActivar(servidor.catalogo)}>{`Activar ${servidor.nombre}`}</Boton>
    </>
  );
}

function Activada({ servidor, id, ocupado, alCambiar }: Pick<Props, 'servidor' | 'ocupado' | 'alCambiar'> & { id: string }) {
  const encendida = servidor.estado === 'activo';
  return (
    <>
      {servidor.sinConfirmar ? <p className="text-sm text-texto-suave">Sus operaciones piden aprobación hasta que las revises.</p> : null}
      <CampoSelect
        etiqueta="Cuando la plataforma agregue operaciones nuevas"
        value={servidor.operacionesNuevas}
        disabled={ocupado}
        onChange={(e) => alCambiar({ id, operacionesNuevas: e.target.value as ServidorMcp['operacionesNuevas'] })}
      >
        <option value="escritura">Se pueden usar, pidiendo aprobación</option>
        <option value="apagada">Quedan apagadas hasta revisarlas</option>
      </CampoSelect>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Link to={`/m/mcp/administrar/${id}`} className="inline-flex min-h-(--alto-control) items-center justify-center rounded-control bg-accion px-3.5 text-sm font-medium text-accion-texto">Revisar operaciones</Link>
        <Boton disabled={ocupado} onClick={() => alCambiar({ id, estado: encendida ? 'apagado' : 'activo' })}>{encendida ? 'Apagar esta plataforma' : 'Encender esta plataforma'}</Boton>
      </div>
    </>
  );
}

/** Una plataforma vista por quien administra: activarla, apagarla y revisar lo que sabe hacer. */
export function TarjetaDePlataforma({ servidor, ocupado, alActivar, alCambiar }: Props) {
  return (
    <article aria-label={servidor.nombre} className="flex min-w-0 flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-titulo text-lg font-semibold [overflow-wrap:anywhere] text-texto">{servidor.nombre}</h3>
          <p className="text-xs text-texto-suave">{servidor.catalogo ? 'De la lista revisada' : 'Agregada a mano'}</p>
          <p className="font-mono text-xs [overflow-wrap:anywhere] text-texto-suave">{servidor.url}</p>
        </div>
        <Insignia tono={servidor.estado === 'activo' ? 'exito' : 'neutro'}>{servidor.estado === null ? 'Sin activar' : servidor.estado === 'activo' ? 'Encendida' : 'Apagada'}</Insignia>
      </header>
      {servidor.id === null ? <SinActivar servidor={servidor} ocupado={ocupado} alActivar={alActivar} /> : <Activada servidor={servidor} id={servidor.id} ocupado={ocupado} alCambiar={alCambiar} />}
    </article>
  );
}
