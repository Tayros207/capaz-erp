import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { ProductoDto } from '@capaz/shared';
import { useAbrirPorEnlace } from '../../shared/rutas/use-abrir-por-enlace.ts';
import { puede } from '../../shared/sesion/sesion.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { BarraDeBusqueda } from '../../shared/ui/datos/barra-de-busqueda.tsx';
import { CargarMas } from '../../shared/ui/datos/cargar-mas.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Lista } from '../../shared/ui/datos/lista.tsx';
import type { Columna } from '../../shared/ui/datos/lista-tipos.ts';
import type { Orden } from '../../shared/ui/datos/logica-lista.ts';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { buscarProductos, datosOError, listarProductos, type EstadoDeListado } from './api.ts';
import { CLAVE_PRODUCTOS } from './claves.ts';
import { HojaNuevoProducto } from './hoja-nuevo-producto.tsx';
import { ETIQUETA_DE_TIPO, formatearPrecio } from './logica.ts';
import { useRetardo } from './use-retardo.ts';

const COLUMNAS: Array<Columna<ProductoDto>> = [
  {
    id: 'nombre',
    titulo: 'Nombre',
    principal: true,
    valorDeOrden: (c) => c.nombre.toLocaleLowerCase('es'),
    celda: (c) => (
      <span className="inline-flex flex-wrap items-center gap-2">
        {c.nombre}
        {c.archivadoEn ? <Insignia tono="neutro">Archivado</Insignia> : null}
      </span>
    ),
  },
  { id: 'tipo', titulo: 'Tipo', celda: (c) => ETIQUETA_DE_TIPO[c.tipo] },
  { id: 'codigo', titulo: 'Código', celda: (c) => c.codigo ?? '—' },
  { id: 'unidad', titulo: 'Unidad', celda: (c) => c.unidad },
  { id: 'precio', titulo: 'Precio', alinear: 'derecha', valorDeOrden: (c) => c.precioUnitarioMilesimas, celda: (c) => formatearPrecio(c.precioUnitarioMilesimas) },
];

const FILTROS_DE_LISTA: ReadonlyArray<{ valor: EstadoDeListado; texto: string }> = [{ valor: 'activos', texto: 'Activos' }, { valor: 'archivados', texto: 'Archivados' }, { valor: 'todos', texto: 'Todos' }];

export function PantallaProductos() {
  const yo = useYo();
  const navegar = useNavigate();
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState<EstadoDeListado>('activos');
  const [orden, setOrden] = useState<Orden>(null);
  const [nuevo, setNuevo] = useState(false);
  const consulta = useRetardo(texto.trim(), 300);
  const buscando = consulta.length > 0;

  const lista = useInfiniteQuery({
    queryKey: [...CLAVE_PRODUCTOS, 'lista', estado],
    queryFn: async ({ pageParam }) => datosOError(await listarProductos(estado, pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
    enabled: !buscando,
  });
  const busqueda = useQuery({
    queryKey: [...CLAVE_PRODUCTOS, 'buscar', consulta],
    queryFn: async () => datosOError(await buscarProductos(consulta)),
    enabled: buscando,
  });

  const activa = buscando ? busqueda : lista;
  const filas: readonly ProductoDto[] = buscando ? (busqueda.data?.items ?? []) : (lista.data?.pages.flatMap((p) => p.items) ?? []);
  const puedeEditar = !!yo && puede(yo, 'productos:editar');
  useAbrirPorEnlace(['producto'], puedeEditar, () => setNuevo(true));
  const abrir = (id: string) => void navegar(`/productos/${id}`);
  const irA = (id: string) => {
    setNuevo(false);
    abrir(id);
  };

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina
        titulo="Productos"
        accionPrincipal={puedeEditar ? <Boton variante="primario" icono="mas" onClick={() => setNuevo(true)}>Nuevo producto</Boton> : undefined}
        accionesSecundarias={<Boton onClick={() => void navegar('/productos/precios')}>Precios de proveedores</Boton>}
      />
      <div className="flex flex-col gap-3">
        <BarraDeBusqueda valor={texto} onCambio={setTexto} etiqueta="Buscar productos" placeholder="Buscar por nombre o código…" />
        {buscando ? null : <ChipsDeFiltro etiqueta="Mostrar" valor={estado} alCambiar={setEstado} opciones={FILTROS_DE_LISTA} />}
      </div>

      {activa.isPending && activa.fetchStatus !== 'idle' ? (
        <div aria-busy="true" aria-label="Cargando productos" className="flex flex-col gap-2">
          <Esqueleto className="h-12" />
          <Esqueleto className="h-12" />
          <Esqueleto className="h-12" />
        </div>
      ) : activa.isError ? (
        <EstadoVacio titulo="No pudimos cargar los productos" descripcion={activa.error.message} icono="caja" accion={<Boton onClick={() => void activa.refetch()}>Reintentar</Boton>} />
      ) : (
        <>
          <Lista
            etiqueta="Productos"
            columnas={COLUMNAS}
            filas={filas}
            clave={(c) => c.id}
            orden={orden}
            onOrden={setOrden}
            onAbrir={(c) => abrir(c.id)}
            vacio={
              <EstadoVacio
                titulo={buscando ? 'Ningún producto se parece a eso' : 'Todavía no hay productos'}
                descripcion={buscando ? 'Prueba con otro nombre o crea uno nuevo.' : 'Lo que vendes aparecerá aquí: productos y servicios.'}
                icono="caja"
                accion={puedeEditar ? <Boton variante="primario" onClick={() => setNuevo(true)}>Nuevo producto</Boton> : undefined}
              />
            }
          />
          {buscando ? null : <CargarMas cursor={lista.hasNextPage ? (lista.data?.pages.at(-1)?.siguiente ?? null) : null} cargando={lista.isFetchingNextPage} onCargar={() => void lista.fetchNextPage()} resumen={`Mostrando ${filas.length}`} />}
        </>
      )}

      <HojaNuevoProducto abierto={nuevo} alCerrar={() => setNuevo(false)} alAbrirExistente={irA} alCrear={irA} />
    </div>
  );
}
