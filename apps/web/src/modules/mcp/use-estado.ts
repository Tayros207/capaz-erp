import { useQuery } from '@tanstack/react-query';
import { datosOError } from '../../shared/api/consultas.ts';
import { puede } from '../../shared/sesion/sesion.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { CLAVE_INTERRUPTOR, CLAVE_SERVIDOR_ENCENDIDO, estadoEnElServidor, listarConectores } from './api.ts';
import { empresaEncendida } from './logica.ts';

/** ¿Se puede usar en ESTE servidor? Mientras se comprueba no se ofrece nada; si no se puede saber, se deja intentar. */
export function useEstadoDelServidor(): 'comprobando' | 'apagado' | 'listo' {
  const consulta = useQuery({ queryKey: CLAVE_SERVIDOR_ENCENDIDO, queryFn: () => estadoEnElServidor() });
  if (consulta.isPending) return 'comprobando';
  return consulta.data === 'apagado' ? 'apagado' : 'listo';
}

/** El interruptor de la empresa; solo lo puede mirar quien ve las conexiones. */
export function useConectores(activa: boolean) {
  return useQuery({ queryKey: CLAVE_INTERRUPTOR, queryFn: async () => datosOError(await listarConectores()).items, enabled: activa });
}

/** `true` solo si se SABE que la empresa las apagó; quien no ve las conexiones no puede saberlo (el servidor lo dirá). */
export function useEmpresaApagada(): boolean {
  const yo = useYo();
  const conectores = useConectores(!!yo && puede(yo, 'conexiones:ver'));
  return conectores.data ? !empresaEncendida(conectores.data) : false;
}
