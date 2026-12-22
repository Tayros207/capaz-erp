import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatearSoles, type PagoAlPersonalDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { CargarMas } from '../../shared/ui/datos/cargar-mas.tsx';
import { Lista } from '../../shared/ui/datos/lista.tsx';
import type { Columna } from '../../shared/ui/datos/lista-tipos.ts';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { cargarActivos } from './api.ts';
import { listarPagos, type FiltroDePagos } from './api-pagos.ts';
import { CLAVE_PERSONAL } from './claves.ts';
import { HojaDePagoHecho } from './hoja-de-pago-hecho.tsx';
import { formatearDia } from './logica.ts';
import { ETIQUETA_DE_PAGO, rangoDeMes, textoDePeriodo, TONO_DE_PAGO } from './logica-pagos.ts';
import { Cargando } from './marco.tsx';

const monto = (p: PagoAlPersonalDto) => <span className={p.estado === 'anulado' ? 'tabular-nums text-texto-suave line-through' : 'font-medium tabular-nums'}>{formatearSoles(p.aPagarCentimos)}</span>;

const COLUMNAS: Array<Columna<PagoAlPersonalDto>> = [
  { id: 'persona', titulo: 'Persona', principal: true, celda: (p) => p.colaboradorNombre },
  { id: 'codigo', titulo: 'Código', celda: (p) => p.codigo ?? '—' },
  { id: 'periodo', titulo: 'Período', celda: (p) => (p.tipo === 'suelto' ? 'Pago suelto' : textoDePeriodo({ desde: p.periodoDesde, hasta: p.periodoHasta })), valorDeOrden: (p) => p.periodoHasta },
  { id: 'fecha', titulo: 'Fecha de pago', celda: (p) => formatearDia(p.pagadoEl), valorDeOrden: (p) => p.pagadoEl ?? '' },
  { id: 'monto', titulo: 'A pagar', alinear: 'derecha', celda: monto, valorDeOrden: (p) => p.aPagarCentimos },
  { id: 'estado', titulo: 'Estado', celda: (p) => <Insignia tono={TONO_DE_PAGO[p.estado]}>{ETIQUETA_DE_PAGO[p.estado]}</Insignia> },
];

const ESTADOS: ReadonlyArray<{ valor: FiltroDePagos; texto: string }> = [
  { valor: 'pagados', texto: 'Pagados' },
  { valor: 'por_pagar', texto: 'Por pagar' },
  { valor: 'anulados', texto: 'Anulados' },
  { valor: 'todos', texto: 'Todos' },
];

type Filtros = { estado: FiltroDePagos; colaboradorId: string; mes: string };

function BarraDeFiltros({ filtros, alCambiar }: { filtros: Filtros; alCambiar: (c: Partial<Filtros>) => void }) {
  const personas = useQuery({ queryKey: [...CLAVE_PERSONAL, 'activos'], queryFn: cargarActivos });
  return (
    <div className="flex flex-col gap-3">
      <ChipsDeFiltro etiqueta="Mostrar" valor={filtros.estado} opciones={ESTADOS} alCambiar={(estado) => alCambiar({ estado })} envolver />
      <div className="grid gap-3 sm:max-w-xl sm:grid-cols-2">
        <CampoSelect etiqueta="Persona" value={filtros.colaboradorId} onChange={(e) => alCambiar({ colaboradorId: e.target.value })}>
          <option value="">Todas</option>
          {(personas.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </CampoSelect>
        <Campo etiqueta="Mes" type="month" value={filtros.mes} onChange={(e) => alCambiar({ mes: e.target.value })} />
      </div>
    </div>
  );
}

type Props = { puedeAnular: boolean; alCorregir: (anulado: PagoAlPersonalDto) => void };

/** Historial: los pagos del más reciente al más antiguo, con filtro por estado, persona y mes. */
export function HistorialDePagos({ puedeAnular, alCorregir }: Props) {
  const [filtros, setFiltros] = useState<Filtros>({ estado: 'pagados', colaboradorId: '', mes: '' });
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const rango = rangoDeMes(filtros.mes);
  const lista = useInfiniteQuery({
    queryKey: [...CLAVE_PERSONAL, 'pagos', 'historial', filtros],
    queryFn: async ({ pageParam }) => datosOError(await listarPagos({ estado: filtros.estado, ...(filtros.colaboradorId && { colaboradorId: filtros.colaboradorId }), ...(rango ?? {}) }, pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
  });
  const filas = lista.data?.pages.flatMap((p) => p.items) ?? [];
  const abierto = filas.find((p) => p.id === abiertoId) ?? null;
  const cerrar = () => setAbiertoId(null);
  return (
    <div className="flex flex-col gap-4">
      <BarraDeFiltros filtros={filtros} alCambiar={(c) => setFiltros((f) => ({ ...f, ...c }))} />
      {lista.isPending ? (
        <Cargando etiqueta="Cargando pagos" />
      ) : lista.isError ? (
        <EstadoVacio titulo="No pudimos cargar los pagos" descripcion={lista.error.message} icono="cobro" accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>} />
      ) : (
        <>
          <Lista etiqueta="Pagos al personal" columnas={COLUMNAS} filas={filas} clave={(p) => p.id} onAbrir={(p) => setAbiertoId(p.id)} vacio={<EstadoVacio titulo="Ningún pago con esos filtros" descripcion="Los pagos que marques como pagados aparecerán aquí." icono="cobro" />} />
          <CargarMas cursor={lista.hasNextPage ? (lista.data?.pages.at(-1)?.siguiente ?? null) : null} cargando={lista.isFetchingNextPage} onCargar={() => void lista.fetchNextPage()} resumen={`Mostrando ${filas.length}`} />
        </>
      )}
      <HojaDePagoHecho pago={abierto} puedeAnular={puedeAnular} alCerrar={cerrar} alCorregir={(anulado) => { cerrar(); alCorregir(anulado); }} />
    </div>
  );
}
