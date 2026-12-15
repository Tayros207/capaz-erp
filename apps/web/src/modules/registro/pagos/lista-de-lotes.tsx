import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { formatearSoles, type LoteDePagoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { CargarMas } from '../../../shared/ui/datos/cargar-mas.tsx';
import type { Columna } from '../../../shared/ui/datos/lista-tipos.ts';
import { Lista } from '../../../shared/ui/datos/lista.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { formatearDia } from '../logica.ts';
import { listarLotes, POR_PAGINA_DE_PAGOS } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { textoDeCuentaPagadora } from './logica-lotes.ts';
import { InsigniaDeLote } from './piezas.tsx';

const COLUMNAS: Array<Columna<LoteDePagoDto>> = [
  { id: 'codigo', titulo: 'Lote', principal: true, celda: (l) => l.codigo },
  { id: 'fecha', titulo: 'Fecha', sinCorte: true, celda: (l) => formatearDia(l.fecha) },
  { id: 'estado', titulo: 'Estado', celda: (l) => <InsigniaDeLote estado={l.estado} /> },
  { id: 'pagos', titulo: 'Pagos', celda: (l) => `${l.cantidadPagados} de ${l.cantidadDePagos} pagados` },
  { id: 'cuenta', titulo: 'Cuenta pagadora', celda: (l) => textoDeCuentaPagadora(l.cuentaPagadora) ?? '—' },
  { id: 'total', titulo: 'Total', alinear: 'derecha', celda: (l) => <span className="font-semibold tabular-nums">{formatearSoles(l.totalCentimos)}</span> },
];

/** Los lotes de la empresa, del más reciente al más antiguo. */
export function ListaDeLotes({ alIrAAprobados, puedeArmar }: { alIrAAprobados: () => void; puedeArmar: boolean }) {
  const navegar = useNavigate();
  const lista = useInfiniteQuery({
    queryKey: [...CLAVE_PAGOS, 'lotes'],
    queryFn: async ({ pageParam }) => datosOError(await listarLotes({ limite: POR_PAGINA_DE_PAGOS, ...(pageParam ? { cursor: pageParam } : {}) })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
  });
  if (lista.isPending) return <div aria-busy="true" aria-label="Cargando lotes" className="flex flex-col gap-2"><Esqueleto className="h-12" /><Esqueleto className="h-12" /></div>;
  if (lista.isError) return <EstadoVacio titulo="No pudimos cargar los lotes" descripcion={lista.error.message} icono="caja" accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>} />;
  const filas = lista.data.pages.flatMap((p) => p.items);
  return (
    <>
      <Lista
        etiqueta="Lotes de pago"
        columnas={COLUMNAS}
        filas={filas}
        clave={(l) => l.id}
        onAbrir={(l) => void navegar(`/m/registro/pagos/lotes/${l.id}`)}
        vacio={
          <EstadoVacio
            titulo="Todavía no hay lotes"
            descripcion="Un lote junta pagos aprobados para pagarlos en el banco de una sola vez. Se arma desde la pestaña «Aprobados»."
            icono="caja"
            accion={puedeArmar ? <Boton variante="primario" onClick={alIrAAprobados}>Ir a los aprobados</Boton> : undefined}
          />
        }
      />
      <CargarMas cursor={lista.hasNextPage ? (lista.data.pages.at(-1)?.siguiente ?? null) : null} cargando={lista.isFetchingNextPage} onCargar={() => void lista.fetchNextPage()} resumen={`Mostrando ${filas.length}`} />
    </>
  );
}
