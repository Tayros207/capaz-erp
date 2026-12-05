import type { Borrador } from '@capaz/shared';
import { BloqueDeTexto } from './bloque-de-texto.tsx';
import { cambioPedido } from './logica-cambio.ts';
import { useNombreDeServidor } from './servidores.ts';
import { datosALaVista } from './texto-a-la-vista.ts';

const NOTA: Record<Borrador['estado'], string> = {
  pendiente: 'Al aprobar verás el resumen completo y tendrás que confirmar. Capaz no puede deshacer lo que se haga allá.',
  aprobado: 'Esta propuesta ya se aprobó. La respuesta de la plataforma solo se muestra al aprobar: para ver cómo quedó, ábrelo allá.',
  descartado: 'Esta propuesta se descartó: no se envió nada.',
};

/** Lo que el asistente propone hacer en una plataforma ajena: dónde, qué operación y con qué datos. */
export function VistaDelCambio({ args, estado = 'pendiente' }: { args: unknown; estado?: Borrador['estado'] }) {
  const c = cambioPedido(args);
  const nombre = useNombreDeServidor(c.servidorId);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-sm text-texto-suave">Dónde</dt>
          <dd className="font-medium [overflow-wrap:anywhere] text-texto">{nombre ?? 'Un servicio conectado'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm text-texto-suave">Qué hará allá</dt>
          <dd className="font-mono text-sm [overflow-wrap:anywhere] text-texto">{c.operacion || '—'}</dd>
        </div>
      </dl>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm text-texto-suave">{estado === 'pendiente' ? 'Esto es lo que se enviará:' : 'Datos de la propuesta:'}</p>
        <BloqueDeTexto etiqueta="Datos de la propuesta" texto={datosALaVista(c.datos)} />
      </div>
      <p className="text-sm text-texto-suave">{NOTA[estado]}</p>
    </div>
  );
}
