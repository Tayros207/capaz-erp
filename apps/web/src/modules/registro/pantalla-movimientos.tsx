import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { CuentaDto, MovimientoDeListadoDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { CargarMas } from '../../shared/ui/datos/cargar-mas.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { MenuDeAcciones } from '../../shared/ui/datos/menu-de-acciones.tsx';
import { Lista } from '../../shared/ui/datos/lista.tsx';
import type { Columna } from '../../shared/ui/datos/lista-tipos.ts';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { useAbrirPorEnlace } from '../../shared/rutas/use-abrir-por-enlace.ts';
import { listarMovimientos, POR_PAGINA } from './api.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { columnaDePapelera, columnasPorTrabajo, COLUMNAS_DE_PAPELERA, COLUMNAS_PAGO_POR_PAGO } from './columnas-de-movimientos.tsx';
import { CamposDeFiltro } from './filtros-de-movimientos.tsx';
import { HojaDeMovimiento } from './hoja-movimiento.tsx';
import { HojaDeTransferencia } from './hoja-transferencia.tsx';
import { HojaParaQuitar } from './hoja-quitar.tsx';
import { errorDeRango, FILTROS_VACIOS, puedeTransferir, type FiltrosDeMovimientos, type TipoDeMovimiento } from './logica.ts';
import { argumentosDeVista, ETIQUETA_DE_VISTA, rutaDeFila, vistaDe, type Vista } from './logica-movimientos.ts';
import { useCuentas, usePuedeEditar } from './use-registro.ts';
import { useMovimientosConTrabajo } from './use-trabajos.ts';

const ENLACE = 'font-medium text-accion underline';
const OPCIONES_DE_VISTA = (Object.keys(ETIQUETA_DE_VISTA) as Vista[]).map((valor) => ({ valor, texto: ETIQUETA_DE_VISTA[valor] }));

/** La vista elegida vive en la dirección (`?ver=pagos`): al volver de una ficha se conserva. La Papelera es siempre pago por pago. */
function useVista(papelera: boolean): [Vista, (v: Vista) => void] {
  const [parametros, setParametros] = useSearchParams();
  const vista = papelera ? 'pagos' : vistaDe(parametros.get('ver'));
  const cambiar = (v: Vista) => setParametros((p) => { if (v === 'pagos') p.set('ver', v); else p.delete('ver'); return p; }, { replace: true });
  return [vista, cambiar];
}

type PropsDeLista = { filtros: FiltrosDeMovimientos; inicial: FiltrosDeMovimientos; vista: Vista; papelera: boolean; alNuevo?: () => void };

function Vacio({ conFiltros, papelera, alNuevo }: { conFiltros: boolean; papelera: boolean; alNuevo?: () => void }) {
  return (
    <EstadoVacio
      titulo={conFiltros ? 'Ningún movimiento con esos filtros' : papelera ? 'La papelera está vacía' : 'Todavía no hay movimientos'}
      descripcion={conFiltros ? 'Cambia las fechas, el tipo o la cuenta.' : papelera ? 'Lo que anules o corrijas aparecerá aquí y podrás restaurarlo.' : 'Los ingresos y egresos que registres aparecerán aquí.'}
      icono="caja"
      accion={alNuevo && !conFiltros ? <Boton variante="primario" onClick={alNuevo}>Nuevo ingreso</Boton> : undefined}
    />
  );
}

/** Debajo de la lista: dónde cuadrar la caja (en «Por trabajo») y dónde están los anulados. */
function NotasDeLaLista({ vista }: { vista: Vista }) {
  return (
    <div className="flex flex-col gap-1 text-sm text-texto-suave">
      {vista === 'trabajo' ? <p>Para cuadrar la caja usa “Pago por pago” o “<Link to="/m/registro/caja" className={ENLACE}>Caja del día</Link>”.</p> : null}
      <p>¿Buscas uno anulado o corregido? Está en la <Link to="/m/registro/papelera" className={ENLACE}>Papelera</Link>.</p>
    </div>
  );
}

/** Las columnas de la vista; fuera de la Papelera, quien puede anular tiene además el botón para mandar la fila allí. */
function useColumnas(vista: Vista, papelera: boolean, alQuitar: (m: MovimientoDeListadoDto) => void): Array<Columna<MovimientoDeListadoDto>> {
  const navegar = useNavigate();
  const puedeAbonar = usePuedeEditar('registro:editar');
  const puedeAnular = usePuedeEditar('registro:anular');
  if (papelera) return COLUMNAS_DE_PAPELERA;
  const base: Array<Columna<MovimientoDeListadoDto>> = vista === 'pagos' ? COLUMNAS_PAGO_POR_PAGO : columnasPorTrabajo({ puedeAbonar, ir: (ruta) => void navegar(ruta) });
  return puedeAnular ? [...base, columnaDePapelera(alQuitar)] : base;
}

/** La lista con sus estados de carga, error y vacío, «Cargar más» y las notas del pie. */
function ListaDeMovimientos({ filtros, inicial, vista, papelera, alNuevo }: PropsDeLista) {
  const navegar = useNavigate();
  const [aQuitar, setAQuitar] = useState<MovimientoDeListadoDto | null>(null);
  const columnas = useColumnas(vista, papelera, setAQuitar);
  const lista = useInfiniteQuery({
    queryKey: [...CLAVE_REGISTRO, 'movimientos', vista, filtros],
    queryFn: async ({ pageParam }) => datosOError(await listarMovimientos(argumentosDeVista(filtros, vista, POR_PAGINA, pageParam))),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
    enabled: !errorDeRango(filtros),
  });
  const filas = useMovimientosConTrabajo<MovimientoDeListadoDto>(lista.data?.pages.flatMap((p) => p.items) ?? []);
  if (lista.isPending && lista.fetchStatus !== 'idle') {
    return <div aria-busy="true" aria-label="Cargando movimientos" className="flex flex-col gap-2"><Esqueleto className="h-12" /><Esqueleto className="h-12" /><Esqueleto className="h-12" /></div>;
  }
  if (lista.isError) return <EstadoVacio titulo="No pudimos cargar los movimientos" descripcion={lista.error.message} icono="caja" accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>} />;
  // En «Por trabajo» el estado no cuenta (siempre se ve lo vigente).
  const conFiltros = JSON.stringify(vista === 'trabajo' ? { ...filtros, estado: inicial.estado } : filtros) !== JSON.stringify(inicial);
  const n = filas.length;
  return (
    <>
      <Lista etiqueta={papelera ? 'Papelera' : 'Movimientos'} columnas={columnas} filas={filas} clave={(m) => m.id} onAbrir={(m) => void navegar(rutaDeFila(m))} vacio={<Vacio conFiltros={conFiltros} papelera={papelera} alNuevo={alNuevo} />} />
      <CargarMas
        cursor={lista.hasNextPage ? (lista.data?.pages.at(-1)?.siguiente ?? null) : null}
        cargando={lista.isFetchingNextPage}
        onCargar={() => void lista.fetchNextPage()}
        resumen={vista === 'trabajo' ? `Mostrando ${n} ${n === 1 ? 'línea' : 'líneas'}` : `Mostrando ${n}`}
      />
      {papelera ? null : <NotasDeLaLista vista={vista} />}
      <HojaParaQuitar fila={aQuitar} alCerrar={() => setAQuitar(null)} />
    </>
  );
}

type PropsDeAcciones = { cuentas: readonly CuentaDto[]; escribe: boolean; alNuevo: (t: TipoDeMovimiento) => void; alTransferir: () => void };

/** Lo de todos los días a la vista; transferir, las cuentas y la Papelera, en «Opciones». */
function Acciones({ cuentas, escribe, alNuevo, alTransferir }: PropsDeAcciones) {
  const navegar = useNavigate();
  const transferible = puedeTransferir(cuentas);
  const transferir = { etiqueta: transferible ? 'Transferir entre cuentas' : 'Transferir (necesitas dos cuentas)', deshabilitada: !transferible, onSeleccionar: alTransferir };
  const mas = [
    ...(escribe ? [transferir] : []),
    { etiqueta: 'Cuentas y categorías', onSeleccionar: () => void navegar('/m/registro/ajustes') },
    { etiqueta: 'Papelera', onSeleccionar: () => void navegar('/m/registro/papelera') },
  ];
  return (
    <>
      <MenuDeAcciones etiqueta="Opciones de Dinero" texto="Opciones" acciones={mas} />
      {escribe ? <Boton icono="mas" onClick={() => alNuevo('egreso')}>Nuevo egreso</Boton> : null}
    </>
  );
}

/**
 * Movimientos de la empresa, en dos vistas: «Por trabajo» (los pagos de una deuda juntos, por defecto) y «Pago por pago»
 * (el libro de caja, una fila por movimiento). Con `papelera`, solo los anulados: se abren para restaurarlos.
 */
export function PantallaMovimientos({ papelera = false }: { papelera?: boolean }) {
  const puedeEditar = usePuedeEditar();
  const cuentas = useCuentas();
  const [vista, cambiarVista] = useVista(papelera);
  const inicial: FiltrosDeMovimientos = papelera ? { ...FILTROS_VACIOS, estado: 'anulados' } : FILTROS_VACIOS;
  const [filtros, setFiltros] = useState<FiltrosDeMovimientos>(inicial);
  const [nuevo, setNuevo] = useState<TipoDeMovimiento | null>(null);
  const [transfiriendo, setTransfiriendo] = useState(false);
  const escribe = puedeEditar && !papelera;
  const listaDeCuentas = cuentas.data?.items ?? [];
  // Espera a las cuentas: la hoja elige la principal al montarse y, si aún no llegaron, quedaría «Sin cuenta».
  useAbrirPorEnlace(['ingreso', 'egreso'], escribe && !cuentas.isPending, (v) => setNuevo(v as TipoDeMovimiento));

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina
        titulo={papelera ? 'Papelera' : 'Movimientos'}
        accionPrincipal={escribe ? <Boton variante="primario" icono="mas" onClick={() => setNuevo('ingreso')}>Nuevo ingreso</Boton> : undefined}
        accionesSecundarias={papelera ? undefined : <Acciones cuentas={listaDeCuentas} escribe={escribe} alNuevo={setNuevo} alTransferir={() => setTransfiriendo(true)} />}
      />
      {papelera ? (
        <p className="text-sm text-texto-suave">Aquí están los movimientos anulados o reemplazados por una corrección. Ábrelos para restaurarlos; nada se borra.</p>
      ) : (
        <ChipsDeFiltro etiqueta="Ver" valor={vista} alCambiar={cambiarVista} opciones={OPCIONES_DE_VISTA} />
      )}
      <CamposDeFiltro filtros={filtros} alCambiar={(c) => setFiltros((f) => ({ ...f, ...c }))} cuentas={listaDeCuentas} conEstado={!papelera && vista === 'pagos'} />
      <ListaDeMovimientos filtros={filtros} inicial={inicial} vista={vista} papelera={papelera} alNuevo={escribe ? () => setNuevo('ingreso') : undefined} />
      <HojaDeTransferencia abierto={transfiriendo} cuentas={listaDeCuentas} alCerrar={() => setTransfiriendo(false)} />
      <HojaDeMovimiento tipo={nuevo} cuentas={listaDeCuentas} alCerrar={() => setNuevo(null)} />
    </div>
  );
}
