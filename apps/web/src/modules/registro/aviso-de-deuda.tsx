import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { formatearSoles } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { listarDeudas } from './api.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { loQueDebe, rutaParaAbonar } from './logica-movimientos.ts';

const A_LA_VISTA = 3;

/**
 * Al anotar un ingreso de alguien que ya debe, lo dice antes de guardar: si está pagando eso, va en su cuenta. Anotado
 * suelto, el dinero entraría dos veces en las sumas y la cuenta seguiría abierta.
 */
export function AvisoDeLoQueDebe({ contactoId, alIr }: { contactoId: string; alIr: () => void }) {
  const deudas = useQuery({
    queryKey: [...CLAVE_REGISTRO, 'lo-que-debe', contactoId],
    queryFn: async () => datosOError(await listarDeudas({ tipo: 'por_cobrar', estado: 'abiertas', contactoId, limite: 100 })),
  });
  const { totalCentimos, cuentas } = loQueDebe(deudas.data?.items ?? []);
  if (cuentas.length === 0) return null;
  const otras = cuentas.length - A_LA_VISTA;
  return (
    <div role="status" className="flex flex-col gap-2 rounded-control border border-aviso/40 bg-aviso/10 p-3">
      <p className="font-semibold text-texto">
        Este cliente ya te debe {deudas.data?.siguiente ? 'más de ' : ''}
        {formatearSoles(totalCentimos)}.
      </p>
      <p className="text-sm text-texto-suave">Si te está pagando eso, cóbralo en su cuenta: así baja lo que debe y no se suma dos veces.</p>
      <ul className="flex flex-col divide-y divide-borde">
        {cuentas.slice(0, A_LA_VISTA).map((d) => (
          <li key={d.id} className="flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate text-sm text-texto">{d.concepto}</span>
            <span className="shrink-0 text-sm font-medium tabular-nums text-texto">{formatearSoles(d.saldoCentimos)}</span>
            <Link to={rutaParaAbonar(d.id)} onClick={alIr} aria-label={`Cobrar ${d.codigo}`} className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-primario underline underline-offset-2">
              Cobrar
            </Link>
          </li>
        ))}
      </ul>
      {otras > 0 ? <p className="text-sm text-texto-suave">Y {otras === 1 ? 'una cuenta más' : `${otras} cuentas más`}.</p> : null}
    </div>
  );
}
