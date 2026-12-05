import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { CLAVE_MCP } from '../../core/externo/servidores.ts';
import { SiguientePaso } from '../../shared/ui/siguiente-paso.tsx';
import { completarCuenta } from './api.ts';
import { AVISO_APAGADO_EN_SERVIDOR, leerRetorno, mensajeDeFalloDeConexion, TITULO_APAGADO_EN_SERVIDOR, type Retorno } from './logica.ts';
import { Cargando } from './marco.tsx';

export const RUTA_DE_RETORNO = '/conecta/retorno';

const aMisConexiones = <Link to="/m/mcp" className="inline-flex min-h-(--alto-control) items-center rounded-control bg-accion px-5 font-medium text-accion-texto">Ir a Mis conexiones</Link>;

/**
 * Termina la conexión UNA sola vez (el `state` no sirve dos veces). La consulta queda fuera de la familia `mcp` para que
 * refrescar las listas no la vuelva a disparar.
 */
function Terminar({ retorno }: { retorno: Retorno }) {
  const cliente = useQueryClient();
  const consulta = useQuery({ queryKey: ['retorno-de-conexion', retorno.state], queryFn: () => completarCuenta(retorno), staleTime: Infinity, gcTime: Infinity, retry: false });
  const r = consulta.data;
  useEffect(() => {
    if (r) void cliente.invalidateQueries({ queryKey: CLAVE_MCP });
  }, [r, cliente]);

  if (!r) return <Cargando etiqueta="Terminando de conectar" />;
  if (r.ok && 'datos' in r) {
    return (
      <SiguientePaso tono="exito" titulo={`Listo: tu cuenta de ${r.datos.servidorNombre} quedó conectada`} texto="Ya puedes pedirle al asistente que busque ahí.">
        {aMisConexiones}
      </SiguientePaso>
    );
  }
  if ('error' in r && r.error.codigo === 'apagado') {
    return (
      <SiguientePaso tono="neutro" titulo={TITULO_APAGADO_EN_SERVIDOR} texto={AVISO_APAGADO_EN_SERVIDOR}>
        {aMisConexiones}
      </SiguientePaso>
    );
  }
  const mensaje = 'error' in r ? mensajeDeFalloDeConexion(r.error.codigo, r.error.mensaje) : 'No se pudo completar.';
  return (
    <SiguientePaso tono="peligro" titulo="No se pudo conectar" texto={`${mensaje} Puedes volver a intentarlo desde Mis conexiones.`}>
      {aMisConexiones}
    </SiguientePaso>
  );
}

/** `/conecta/retorno`: aquí vuelve el navegador después de dar (o negar) el permiso en la plataforma. */
export function PantallaRetorno() {
  const { search } = useLocation();
  const [retorno] = useState(() => leerRetorno(search));
  // El código de un solo uso no se queda en la barra de direcciones ni en el historial.
  useEffect(() => {
    if (window.location.search) window.history.replaceState(window.history.state, '', RUTA_DE_RETORNO);
  }, []);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <h1 className="font-titulo text-2xl font-semibold text-texto">Conectando tu cuenta</h1>
      {retorno ? (
        <Terminar retorno={retorno} />
      ) : (
        <SiguientePaso tono="neutro" titulo="No hay nada que terminar" texto="Si estabas conectando una cuenta, empieza de nuevo desde Mis conexiones.">
          {aMisConexiones}
        </SiguientePaso>
      )}
    </div>
  );
}
