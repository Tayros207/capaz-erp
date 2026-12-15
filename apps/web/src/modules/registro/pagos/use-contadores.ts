import { useQueries } from '@tanstack/react-query';
import { datosOError } from '../../../shared/api/consultas.ts';
import { listarLotes, listarPagos } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { ESTADO_DE_PESTANA, TOPE_DE_CONTADOR, textoDeContador, type PestanaDePagos } from './logica-pagos.ts';
import { loteVivo } from './logica-lotes.ts';

const PESTANAS_DE_PAGOS = ['por_aprobar', 'aprobados', 'pagados'] as const;

/** El número de cada pestaña (hasta 100; más, «100+»). Si una consulta falla, esa pestaña simplemente no lleva número. */
export function useContadoresDeLaBandeja(): Record<PestanaDePagos, string | null> {
  const resultados = useQueries({
    queries: [
      ...PESTANAS_DE_PAGOS.map((p) => ({
        queryKey: [...CLAVE_PAGOS, 'contador', p],
        queryFn: async () => {
          const r = datosOError(await listarPagos({ estado: ESTADO_DE_PESTANA[p], limite: TOPE_DE_CONTADOR }));
          return { cantidad: r.items.length, hayMas: r.siguiente !== null };
        },
      })),
      {
        queryKey: [...CLAVE_PAGOS, 'contador', 'lotes'],
        // Los lotes que siguen en marcha: armados o exportados.
        queryFn: async () => {
          const r = datosOError(await listarLotes({ limite: TOPE_DE_CONTADOR }));
          return { cantidad: r.items.filter(loteVivo).length, hayMas: r.siguiente !== null };
        },
      },
    ],
  });
  const texto = (i: number) => (resultados[i]?.data ? textoDeContador(resultados[i].data.cantidad, resultados[i].data.hayMas) : null);
  return { por_aprobar: texto(0), aprobados: texto(1), pagados: texto(2), lotes: texto(3) };
}
