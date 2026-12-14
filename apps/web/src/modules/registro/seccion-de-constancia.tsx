import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { DeudaConAbonosDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { listarConstancias } from './api.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { diaDeInstante } from './constancia.ts';
import { usePuedeEditar } from './use-registro.ts';

const ENLACE = 'w-fit font-medium text-accion underline';

/** En la ficha de lo que te deben: la constancia de cancelación (cuando está pagada) y las que dejaron de valer. */
export function SeccionDeConstancia({ d }: { d: DeudaConAbonosDto }) {
  const puedeEditar = usePuedeEditar('registro:editar');
  const consulta = useQuery({ queryKey: [...CLAVE_REGISTRO, 'constancias', d.id], queryFn: async () => datosOError(await listarConstancias(d.id)), enabled: d.tipo === 'por_cobrar' });
  if (d.tipo !== 'por_cobrar' || !consulta.data) return null;
  const vigente = consulta.data.items.find((c) => c.estado === 'vigente');
  const anuladas = consulta.data.items.filter((c) => c.estado === 'anulada');
  const hayEnlace = d.estado === 'pagada' && (!!vigente || puedeEditar);
  if (!hayEnlace && anuladas.length === 0) return null;
  const ruta = `/m/registro/deudas/${d.id}/constancia`;
  return (
    <section aria-label="Constancia de cancelación" className="flex flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-3 text-texto">
      <h2 className="font-titulo font-semibold">Constancia de cancelación</h2>
      {consulta.data.descuadre ? <p role="alert" className="text-sm text-aviso">{consulta.data.descuadre}</p> : null}
      {hayEnlace ? <Link to={ruta} className={ENLACE}>{vigente ? `Ver ${vigente.codigo}` : 'Emitir constancia'}</Link> : null}
      {anuladas.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm text-texto-suave">
          {anuladas.map((c) => (
            <li key={c.id}>
              <Link to={`${ruta}?ver=${c.id}`} className="underline">{c.codigo}</Link> · Anulada{c.anuladaEn ? ` el ${diaDeInstante(c.anuladaEn)}` : ''}: {c.motivoAnulacion}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
