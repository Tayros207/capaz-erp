import { useQuery } from '@tanstack/react-query';
import { formatearSoles, type MantenimientoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { notificar } from '../../../shared/ui/notificar.ts';
import { unir } from '../../../shared/ui/unir.ts';
import { refrescarProduccion, resolverAccion } from '../acciones.ts';
import { CLAVE_PRODUCCION } from '../claves.ts';
import { Cargando } from '../marco.tsx';
import { anularMantenimiento, archivarMaquina, verMaquina } from './api.ts';
import { dia, estadoDe } from './logica.ts';

type Permisos = { editar: boolean; anular: boolean };

function Anotacion({ x, puedeAnular }: { x: MantenimientoDto; puedeAnular: boolean }) {
  async function anular() {
    const r = await anularMantenimiento(x.id);
    if ('cancelada' in r) return;
    if ('error' in r) return notificar(r.error.mensaje, 'error');
    notificar('Anotación anulada.', 'exito');
    await refrescarProduccion();
  }
  const extra = [x.tipo === 'reparacion' ? 'Reparación' : 'Mantenimiento', x.costoCentimos === null ? '' : formatearSoles(x.costoCentimos), x.quien ?? ''].filter(Boolean).join(' · ');
  return (
    <li className="flex items-start justify-between gap-2 border-t border-borde py-2">
      <div className={unir('min-w-0', x.anuladoEn && 'text-texto-suave line-through')}>
        <p className="break-words font-medium">{dia(x.fecha)} · {x.queSeHizo}</p>
        <p className="text-sm text-texto-suave">{extra}</p>
      </div>
      {x.anuladoEn ? <Insignia>Anulada</Insignia> : puedeAnular ? <Boton variante="fantasma" onClick={() => void anular()}>Anular</Boton> : null}
    </li>
  );
}

function Contenido({ id, permisos, alEditar, alCerrar }: { id: string; permisos: Permisos; alEditar: () => void; alCerrar: () => void }) {
  const q = useQuery({ queryKey: [...CLAVE_PRODUCCION, 'maquina', id], queryFn: async () => datosOError(await verMaquina(id)) });
  if (q.isPending) return <Cargando etiqueta="Cargando historial" />;
  if (q.isError) return <p role="alert" className="text-peligro">{q.error.message}</p>;
  const { maquina, mantenimientos } = q.data;
  const gastado = mantenimientos.filter((x) => !x.anuladoEn).reduce((s, x) => s + (x.costoCentimos ?? 0), 0);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-texto-suave">{[maquina.detalle, estadoDe(maquina).frase].filter(Boolean).join(' · ')}</p>
      {gastado > 0 ? <p className="font-medium text-texto">Anotado en mantenimiento y reparaciones: {formatearSoles(gastado)}</p> : null}
      {mantenimientos.length === 0 ? <p className="text-texto-suave">Todavía no hay nada anotado.</p> : <ul>{mantenimientos.map((x) => <Anotacion key={x.id} x={x} puedeAnular={permisos.anular} />)}</ul>}
      {permisos.editar && !maquina.archivadaEn ? (
        <div className="flex flex-wrap justify-between gap-2 border-t border-borde pt-3">
          <Boton onClick={alEditar}>Editar datos</Boton>
          <Boton variante="fantasma" onClick={() => void resolverAccion(archivarMaquina(maquina.id), 'Máquina quitada. Su historial queda guardado.').then((bien) => bien && alCerrar())}>Ya no se usa</Boton>
        </div>
      ) : null}
    </div>
  );
}

export function HojaDeHistorial({ id, titulo, permisos, alEditar, alCerrar }: { id: string | null; titulo: string; permisos: Permisos; alEditar: () => void; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={id !== null} alCerrar={alCerrar} titulo={titulo}>
      {id ? <Contenido id={id} permisos={permisos} alEditar={alEditar} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
