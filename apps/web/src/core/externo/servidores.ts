import { useQuery } from '@tanstack/react-query';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';

// La lista de plataformas de la empresa: la usan las pantallas de conexiones y todo lo que necesita decir su nombre.

export const CLAVE_MCP = ['mcp'] as const;
export const CLAVE_SERVIDORES_MCP = [...CLAVE_MCP, 'servidores'] as const;

export function useServidoresMcp(activa = true) {
  return useQuery({ queryKey: CLAVE_SERVIDORES_MCP, queryFn: async () => datosOError(await llamar('mcp_servidores_listar', {})).items, enabled: activa });
}

/** El nombre de una plataforma, o `null` si no se puede saber (sin acceso al módulo, o todavía cargando). */
export function useNombreDeServidor(id: string): string | null {
  const servidores = useServidoresMcp(id !== '');
  return servidores.data?.find((s) => s.id === id)?.nombre ?? null;
}
