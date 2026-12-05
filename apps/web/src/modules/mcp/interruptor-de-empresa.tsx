import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Conector } from '@capaz/shared';
import { CLAVE_MCP } from '../../core/externo/servidores.ts';
import { puede } from '../../shared/sesion/sesion.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { confirmar } from '../../shared/ui/confirmar.ts';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { apagarConexion, crearOEncenderConexion } from './api.ts';
import { empresaEncendida, hayConexionCreada } from './logica.ts';
import { useConectores } from './use-estado.ts';

const AL_APAGAR = 'Nadie de la empresa podrá conectar, consultar ni enviar cambios a otras plataformas hasta que lo vuelvas a encender. Las cuentas conectadas no se borran.';
const AL_ENCENDER = 'Cada persona podrá usar otra vez sus cuentas conectadas.';

/** Apaga o enciende. Devuelve el mensaje de error, '' si salió bien o `null` si la persona se arrepintió. */
async function cambiar(encendida: boolean, conectores: readonly Conector[]): Promise<string | null> {
  if (!encendida) {
    const r = await crearOEncenderConexion('Encender las conexiones', 'Encender', AL_ENCENDER);
    if ('cancelada' in r) return null;
    return 'error' in r ? r.error.mensaje : '';
  }
  if (hayConexionCreada(conectores)) {
    if (!(await confirmar('Apagar para toda la empresa', AL_APAGAR, { textoConfirmar: 'Apagar', peligroso: true }))) return null;
  } else {
    // Todavía no hay nada que apagar: primero se deja anotada la conexión (crítica) y enseguida se apaga.
    const creada = await crearOEncenderConexion('Apagar para toda la empresa', 'Apagar', `${AL_APAGAR} Para eso primero queda anotada la conexión:`);
    if ('cancelada' in creada) return null;
    if ('error' in creada) return creada.error.mensaje;
  }
  const r = await apagarConexion();
  return 'error' in r ? r.error.mensaje : '';
}

function useCambiar() {
  const cliente = useQueryClient();
  const [ocupado, setOcupado] = useState(false);
  async function alCambiar(encendida: boolean, conectores: readonly Conector[]) {
    setOcupado(true);
    const fallo = await cambiar(encendida, conectores);
    await cliente.invalidateQueries({ queryKey: CLAVE_MCP });
    setOcupado(false);
    if (fallo) notificar(fallo, 'error');
    else if (fallo === '') notificar(encendida ? 'Conexiones apagadas.' : 'Conexiones encendidas.', 'exito');
  }
  return { ocupado, alCambiar };
}

/** El interruptor de la empresa para todo lo que sale a otra plataforma. */
export function InterruptorDeEmpresa() {
  const yo = useYo();
  const conectores = useConectores(!!yo && puede(yo, 'conexiones:ver'));
  const { ocupado, alCambiar } = useCambiar();
  if (!conectores.data) return conectores.isError ? <p role="alert" className="text-sm text-peligro">{conectores.error.message}</p> : null;
  const encendida = empresaEncendida(conectores.data);
  const gestiona = !!yo && puede(yo, 'conexiones:gestionar');
  return (
    <section aria-label="Interruptor de la empresa" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="flex flex-wrap items-center gap-2 font-titulo text-base font-semibold text-texto">
          Toda la empresa <Insignia tono={encendida ? 'exito' : 'peligro'}>{encendida ? 'Encendido' : 'Apagado'}</Insignia>
        </h2>
        <p className="text-sm text-texto-suave">{encendida ? 'Si algo te preocupa, apágalo aquí: se corta de inmediato para todos.' : 'Nadie puede conectar ni usar otras plataformas.'}</p>
      </div>
      {gestiona ? (
        <Boton variante={encendida ? 'peligro' : 'primario'} cargando={ocupado} onClick={() => void alCambiar(encendida, conectores.data)}>{encendida ? 'Apagar todo' : 'Encender'}</Boton>
      ) : null}
    </section>
  );
}
