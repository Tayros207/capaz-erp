import { useQuery } from '@tanstack/react-query';
import { POLITICA_FISCAL_POR_DEFECTO, type PoliticaFiscalDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { CLAVE_REGISTRO } from '../claves.ts';

// La política fiscal de la empresa, leída del servidor. Mientras carga o si no se pudo leer, rigen los valores de partida.

export const CLAVE_DE_POLITICA = [...CLAVE_REGISTRO, 'politica-fiscal'] as const;

export const POLITICA_DE_PARTIDA: PoliticaFiscalDto = { ...POLITICA_FISCAL_POR_DEFECTO, personalizada: false };

export function usePoliticaFiscal() {
  const consulta = useQuery({ queryKey: CLAVE_DE_POLITICA, queryFn: async () => datosOError(await llamar('politica_fiscal_ver', {})), staleTime: 60_000 });
  return { consulta, politica: consulta.data ?? POLITICA_DE_PARTIDA };
}
