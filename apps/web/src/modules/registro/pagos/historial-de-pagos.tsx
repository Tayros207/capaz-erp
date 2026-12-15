import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AccionDePago } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { CargarMas } from '../../../shared/ui/datos/cargar-mas.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { verHistorialDePagos } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { ListaDeEventos } from './lista-de-eventos.tsx';
import { ACCIONES_FILTRABLES, argumentosDeHistorial, errorDeRangoDelHistorial, type FiltrosDeHistorial } from './logica-historial.ts';
import { useNombreDePersona } from './use-pagos.ts';

/** Quién hizo qué y cuándo con los pagos (el más reciente primero). Solo para quien aprueba pagos. */
export function HistorialDePagos() {
  const [parametros, setParametros] = useSearchParams();
  const pagoId = parametros.get('pago') ?? '';
  const [filtros, setFiltros] = useState<Omit<FiltrosDeHistorial, 'pagoId'>>({ accion: '', desde: '', hasta: '' });
  const nombre = useNombreDePersona();
  const aplicados: FiltrosDeHistorial = { ...filtros, pagoId };
  const lista = useInfiniteQuery({
    queryKey: [...CLAVE_PAGOS, 'historial', aplicados],
    queryFn: async ({ pageParam }) => datosOError(await verHistorialDePagos(argumentosDeHistorial(aplicados, 25, pageParam))),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
  });
  const eventos = lista.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section aria-label="Historial de pagos" className="flex flex-col gap-3">
      <h2 className="font-titulo text-lg font-semibold">Historial</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <CampoSelect etiqueta="Qué pasó" value={filtros.accion} onChange={(e) => setFiltros((f) => ({ ...f, accion: e.target.value as '' | AccionDePago }))}>
          <option value="">Todo</option>
          {ACCIONES_FILTRABLES.map((a) => <option key={a.valor} value={a.valor}>{a.texto}</option>)}
        </CampoSelect>
        <Campo etiqueta="Desde" type="date" value={filtros.desde} onChange={(e) => setFiltros((f) => ({ ...f, desde: e.target.value }))} />
        <Campo etiqueta="Hasta" type="date" value={filtros.hasta} onChange={(e) => setFiltros((f) => ({ ...f, hasta: e.target.value }))} error={errorDeRangoDelHistorial(filtros)} />
      </div>
      {pagoId ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Mostrando solo los hechos de un pago.
          <Boton variante="fantasma" onClick={() => setParametros((p) => { p.delete('pago'); return p; }, { replace: true })}>Ver todos</Boton>
        </p>
      ) : null}
      {lista.isPending ? <div aria-busy="true" aria-label="Cargando historial"><Esqueleto className="h-16" /></div> : null}
      {lista.isError ? <EstadoVacio titulo="No pudimos cargar el historial" descripcion={lista.error.message} icono="caja" accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>} /> : null}
      {lista.data ? <ListaDeEventos etiqueta="Hechos de los pagos" eventos={eventos} nombre={nombre} /> : null}
      <CargarMas cursor={lista.hasNextPage ? (lista.data?.pages.at(-1)?.siguiente ?? null) : null} cargando={lista.isFetchingNextPage} onCargar={() => void lista.fetchNextPage()} resumen={lista.data ? `Mostrando ${eventos.length}` : undefined} />
    </section>
  );
}
