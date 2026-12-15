import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router';
import { formatearSoles, type EstadoDePagoAProveedor, type PagoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { CargarMas } from '../../../shared/ui/datos/cargar-mas.tsx';
import type { Columna } from '../../../shared/ui/datos/lista-tipos.ts';
import { Lista } from '../../../shared/ui/datos/lista.tsx';
import { MenuDeAcciones, type AccionDeMenu } from '../../../shared/ui/datos/menu-de-acciones.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { formatearDia } from '../logica.ts';
import { listarPagos, POR_PAGINA_DE_PAGOS } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import {
  argumentosDeListadoDePagos, hayFiltros, plazoDelPago, sePuedeAnularElPago, sePuedeEditarElPago, textoDeAprobaciones, type FiltrosDePagos, type PermisosDePagos,
} from './logica-pagos.ts';
import { InsigniaDePago, TextoDePlazo } from './piezas.tsx';
import { useHoy, useNombreDePersona } from './use-pagos.ts';

export type AccionSobreUnPago = 'editar' | 'anular';

type Contexto = { hoy: string; permisos: PermisosDePagos; nombre: (id: string) => string; ver: (p: PagoDto) => void; accion: (a: AccionSobreUnPago, p: PagoDto) => void };

function MenuDeFila({ p, c }: { p: PagoDto; c: Contexto }) {
  const acciones: AccionDeMenu[] = [{ etiqueta: 'Ver el pago', onSeleccionar: () => c.ver(p) }];
  if (sePuedeEditarElPago(p, c.permisos)) acciones.push({ etiqueta: 'Editar', onSeleccionar: () => c.accion('editar', p) });
  if (sePuedeAnularElPago(p, c.permisos)) acciones.push({ etiqueta: 'Anular con motivo', peligro: true, onSeleccionar: () => c.accion('anular', p) });
  // Los botones de la fila no deben abrir además la ficha.
  return (
    <span className="inline-flex justify-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <MenuDeAcciones etiqueta={`Acciones de ${p.codigo}`} acciones={acciones} />
    </span>
  );
}

function columnasDePagos(c: Contexto): Array<Columna<PagoDto>> {
  return [
    {
      id: 'proveedor', titulo: 'Proveedor', principal: true,
      celda: (p) => <span className="flex flex-col"><span>{p.proveedorNombre}</span><span className="text-xs font-normal whitespace-nowrap text-texto-suave">{p.codigo}</span></span>,
    },
    { id: 'concepto', titulo: 'Concepto', celda: (p) => p.concepto },
    { id: 'monto', titulo: 'Monto', alinear: 'derecha', celda: (p) => <span className="font-semibold tabular-nums">{formatearSoles(p.montoCentimos)}</span> },
    {
      id: 'vence', titulo: 'Vence', sinCorte: true,
      celda: (p) => <span className="flex flex-col"><span>{formatearDia(p.venceEn)}</span><TextoDePlazo plazo={plazoDelPago(p.venceEn, c.hoy, p.estado)} /></span>,
    },
    { id: 'programo', titulo: 'Lo programó', celda: (p) => c.nombre(p.creadoPor) },
    {
      id: 'estado', titulo: 'Estado',
      celda: (p) => <span className="flex flex-col items-start gap-1"><InsigniaDePago estado={p.estado} /><span className="text-xs text-texto-suave">{textoDeAprobaciones(p)}</span></span>,
    },
    { id: 'acciones', titulo: 'Acciones', alinear: 'derecha', celda: (p) => <MenuDeFila p={p} c={c} /> },
  ];
}

type Props = {
  estado: EstadoDePagoAProveedor;
  filtros: FiltrosDePagos;
  permisos: PermisosDePagos;
  seleccion?: ReadonlySet<string>;
  alSeleccionar?: (s: Set<string>) => void;
  /** Avisa de las filas que se ven, para que la selección no conserve las que salieron por un filtro. */
  alCargar: (pagos: PagoDto[]) => void;
  alAccionar: (a: AccionSobreUnPago, p: PagoDto) => void;
  vacio: { titulo: string; descripcion: string };
};

/** Los pagos de un estado, con filtros, selección y paginación. */
export function ListaDePagos({ estado, filtros, permisos, seleccion, alSeleccionar, alCargar, alAccionar, vacio }: Props) {
  const navegar = useNavigate();
  const hoy = useHoy();
  const nombre = useNombreDePersona();
  const lista = useInfiniteQuery({
    queryKey: [...CLAVE_PAGOS, 'lista', estado, filtros],
    queryFn: async ({ pageParam }) => datosOError(await listarPagos(argumentosDeListadoDePagos(estado, filtros, POR_PAGINA_DE_PAGOS, pageParam))),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
  });
  const filas = useMemo(() => lista.data?.pages.flatMap((p) => p.items) ?? [], [lista.data]);
  useEffect(() => alCargar(filas), [filas, alCargar]);
  if (lista.isPending) {
    return (
      <div aria-busy="true" aria-label="Cargando pagos" className="flex flex-col gap-2">
        <Esqueleto className="h-12" />
        <Esqueleto className="h-12" />
        <Esqueleto className="h-12" />
      </div>
    );
  }
  if (lista.isError) return <EstadoVacio titulo="No pudimos cargar los pagos" descripcion={lista.error.message} icono="caja" accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>} />;
  const ver = (p: PagoDto) => void navegar(`/m/registro/pagos/${p.id}`);
  const contexto: Contexto = { hoy, permisos, nombre, ver, accion: alAccionar };
  return (
    <>
      <Lista
        etiqueta="Pagos"
        columnas={columnasDePagos(contexto)}
        filas={filas}
        clave={(p) => p.id}
        seleccion={seleccion}
        onSeleccion={alSeleccionar}
        onAbrir={ver}
        vacio={<EstadoVacio titulo={hayFiltros(filtros) ? 'Ningún pago con esos filtros' : vacio.titulo} descripcion={hayFiltros(filtros) ? 'Cambia o quita los filtros para ver otros.' : vacio.descripcion} icono="caja" />}
      />
      <CargarMas cursor={lista.hasNextPage ? (lista.data?.pages.at(-1)?.siguiente ?? null) : null} cargando={lista.isFetchingNextPage} onCargar={() => void lista.fetchNextPage()} resumen={`Mostrando ${filas.length}`} />
    </>
  );
}
