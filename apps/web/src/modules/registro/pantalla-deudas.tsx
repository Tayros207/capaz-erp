import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatearSoles, type DeudaDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { Cifra, GrupoDeCifras } from '../../shared/ui/cifra.tsx';
import { CargarMas } from '../../shared/ui/datos/cargar-mas.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import type { Columna } from '../../shared/ui/datos/lista-tipos.ts';
import { Lista } from '../../shared/ui/datos/lista.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { MenuDeAcciones } from '../../shared/ui/datos/menu-de-acciones.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { copiarPagosFijos, listarDeudas, POR_PAGINA, verResumen } from './api.ts';
import { resolverAccion } from './acciones.ts';
import { HojaDeDeudaNueva } from './hoja-deuda-nueva.tsx';
import { HojaProgramarPago } from './pagos/hoja-programar-pago.tsx';
import { aDeudaParaPagar } from './pagos/logica-programar.ts';
import { usePermisosDePagos } from './pagos/use-pagos.ts';
import { usePuedeEditar } from './use-registro.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { useDeudasConTrabajo } from './use-trabajos.ts';
import {
  argumentosDeListadoDeDeudas, diaEnZona, estaAbierta, ETIQUETA_DE_FILTRO_DE_DEUDAS, formatearDia, textoDeEstadoDeDeuda, TITULO_DE_DEUDAS, tonoDeEstadoDeDeuda,
  textoDeFijosCopiados, type FiltroDeDeudas, type TipoDeDeuda,
} from './logica.ts';

function columnasDeDeudas(tipo: TipoDeDeuda, ir: (ruta: string) => void, puedeEditar: boolean, programar?: (d: DeudaDto) => void): Array<Columna<DeudaDto>> {
  const cobrar = tipo === 'por_cobrar';
  return [
    { id: 'contacto', titulo: cobrar ? 'Quién te debe' : 'A quién le debes', principal: true, celda: (d) => d.contactoNombre },
    {
      id: 'concepto',
      titulo: 'Concepto',
      celda: (d) => (
        <span className="flex flex-col">
          <span className="inline-flex flex-wrap items-center gap-2">{d.concepto}{d.fijo ? <Insignia tono="info">Fijo</Insignia> : null}</span>
          <span className="text-xs whitespace-nowrap text-texto-suave">{d.codigo}</span>
        </span>
      ),
    },
    { id: 'vence', titulo: 'Vence', sinCorte: true, celda: (d) => (d.venceEn ? formatearDia(d.venceEn) : '—') },
    { id: 'total', titulo: 'Total', alinear: 'derecha', celda: (d) => <span className="tabular-nums">{formatearSoles(d.totalCentimos)}</span> },
    { id: 'saldo', titulo: 'Falta', alinear: 'derecha', celda: (d) => <span className="font-semibold tabular-nums">{formatearSoles(d.saldoCentimos)}</span> },
    { id: 'estado', titulo: 'Estado', celda: (d) => <Insignia tono={tonoDeEstadoDeDeuda(d)}>{textoDeEstadoDeDeuda(d)}</Insignia> },
    { id: 'acciones', titulo: 'Acciones', alinear: 'derecha', celda: (d) => <AccionesDeFila d={d} ir={ir} puedeEditar={puedeEditar} programar={programar} /> },
  ];
}

function AccionesDeFila({ d, ir, puedeEditar, programar }: { d: DeudaDto; ir: (ruta: string) => void; puedeEditar: boolean; programar?: (d: DeudaDto) => void }) {
  const cobrar = d.tipo === 'por_cobrar';
  return (
    // Los botones de la fila no deben abrir además la ficha.
    <span className="inline-flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {puedeEditar && estaAbierta(d) ? <Boton variante="primario" aria-label={`${cobrar ? 'Cobrar' : 'Pagar'} ${d.codigo}`} onClick={() => ir(`/m/registro/deudas/${d.id}?nuevo=abono`)}>{cobrar ? 'Cobrar' : 'Pagar'}</Boton> : null}
      {cobrar ? <MenuDeAcciones etiqueta={`Acciones de ${d.codigo}`} acciones={[{ etiqueta: 'Estado de cuenta', onSeleccionar: () => ir(`/m/registro/estado-de-cuenta/${d.contactoId}`) }]} /> : null}
      {!cobrar && programar && estaAbierta(d) ? <MenuDeAcciones etiqueta={`Acciones de ${d.codigo}`} acciones={[{ etiqueta: 'Programar pago', onSeleccionar: () => programar(d) }]} /> : null}
    </span>
  );
}

/** Cifras del tipo de deuda (saldo abierto y vencido). Necesitan el permiso de reportes: sin él, no se muestran. */
function CifrasDeDeudas({ tipo }: { tipo: TipoDeDeuda }) {
  const [hoy] = useState(() => diaEnZona(new Date()));
  const resumen = useQuery({ queryKey: [...CLAVE_REGISTRO, 'resumen', hoy], queryFn: async () => datosOError(await verResumen(hoy, hoy)) });
  if (!resumen.data) return null;
  const r = resumen.data;
  const cobrar = tipo === 'por_cobrar';
  const vencidas = cobrar ? r.vencidasPorCobrar : r.vencidasPorPagar;
  return (
    <GrupoDeCifras etiqueta={`Cifras de ${TITULO_DE_DEUDAS[tipo].toLowerCase()}`}>
      <Cifra etiqueta="Saldo abierto" valor={formatearSoles(cobrar ? r.porCobrarCentimos : r.porPagarCentimos)} tono="aviso" />
      <Cifra
        etiqueta="Vencido"
        valor={cobrar ? formatearSoles(r.vencidasPorCobrarCentimos) : `${vencidas} ${vencidas === 1 ? 'deuda' : 'deudas'}`}
        tono={vencidas > 0 ? 'peligro' : 'neutro'}
        ayuda={cobrar ? `${vencidas} ${vencidas === 1 ? 'deuda vencida' : 'deudas vencidas'}` : undefined}
      />
    </GrupoDeCifras>
  );
}

/** Copiar los pagos fijos del mes anterior (solo por pagar y con permiso de edición). */
function BotonDeFijos() {
  const [copiando, setCopiando] = useState(false);
  async function copiarFijos() {
    setCopiando(true);
    const r = await copiarPagosFijos();
    setCopiando(false);
    const ok = !('cancelada' in r) && r.ok && 'datos' in r ? r.datos : null;
    await resolverAccion(r, ok ? textoDeFijosCopiados(ok) : '');
  }
  return <Boton variante="secundario" cargando={copiando} onClick={() => void copiarFijos()}>Copiar pagos fijos del mes anterior</Boton>;
}

/** La lista de deudas con sus estados de carga, error y vacío. */
function ListaDeDeudas({ tipo, estado, programar }: { tipo: TipoDeDeuda; estado: FiltroDeDeudas; programar?: (d: DeudaDto) => void }) {
  const navegar = useNavigate();
  const puedeEditar = usePuedeEditar('registro:editar');
  const lista = useInfiniteQuery({
    queryKey: [...CLAVE_REGISTRO, 'deudas', tipo, estado],
    queryFn: async ({ pageParam }) => datosOError(await listarDeudas(argumentosDeListadoDeDeudas(tipo, estado, POR_PAGINA, pageParam))),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
  });
  const filas = useDeudasConTrabajo<DeudaDto>(lista.data?.pages.flatMap((p) => p.items) ?? []);
  const titulo = TITULO_DE_DEUDAS[tipo];
  if (lista.isPending) {
    return (
      <div aria-busy="true" aria-label={`Cargando ${titulo.toLowerCase()}`} className="flex flex-col gap-2">
        <Esqueleto className="h-12" />
        <Esqueleto className="h-12" />
        <Esqueleto className="h-12" />
      </div>
    );
  }
  if (lista.isError) return <EstadoVacio titulo={`No pudimos cargar ${titulo.toLowerCase()}`} descripcion={lista.error.message} icono="caja" accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>} />;
  return (
    <>
      <Lista
        etiqueta={titulo}
        columnas={columnasDeDeudas(tipo, (ruta) => void navegar(ruta), puedeEditar, programar)}
        filas={filas}
        clave={(d) => d.id}
        onAbrir={(d) => void navegar(`/m/registro/deudas/${d.id}`)}
        vacio={<EstadoVacio titulo="Ninguna deuda con ese estado" descripcion="Cambia el estado para ver otras." icono="caja" />}
      />
      <CargarMas cursor={lista.hasNextPage ? (lista.data?.pages.at(-1)?.siguiente ?? null) : null} cargando={lista.isFetchingNextPage} onCargar={() => void lista.fetchNextPage()} resumen={`Mostrando ${filas.length}`} />
    </>
  );
}

/** Por cobrar y por pagar: la misma pantalla con el tipo de deuda distinto. */
export function PantallaDeudas({ tipo }: { tipo: TipoDeDeuda }) {
  const puedeEditar = usePuedeEditar('registro:editar');
  const [nueva, setNueva] = useState(false);
  const [estado, setEstado] = useState<FiltroDeDeudas>('abiertas');
  const botonDeFijos = tipo === 'por_pagar' && puedeEditar ? <BotonDeFijos /> : undefined;
  const puedeProgramar = usePermisosDePagos().programar && tipo === 'por_pagar';
  const [aProgramar, setAProgramar] = useState<DeudaDto | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo={TITULO_DE_DEUDAS[tipo]} accionPrincipal={puedeEditar ? <Boton variante="primario" icono="mas" onClick={() => setNueva(true)}>Nueva deuda</Boton> : undefined} accionesSecundarias={botonDeFijos} />
      <CifrasDeDeudas tipo={tipo} />
      {tipo === 'por_pagar' ? <Link to="/m/registro/pagos" className="self-start text-sm font-medium text-accion underline underline-offset-2">Ir a la bandeja de pagos a proveedores</Link> : null}
      <Link to={`/m/registro/antiguedad?tipo=${tipo}`} className="self-start text-sm font-medium text-accion underline underline-offset-2">
        Ver por antigüedad: cuánto lleva vencido
      </Link>
      <ChipsDeFiltro etiqueta="Mostrar" valor={estado} alCambiar={setEstado} opciones={Object.entries(ETIQUETA_DE_FILTRO_DE_DEUDAS).map(([valor, texto]) => ({ valor: valor as FiltroDeDeudas, texto }))} />
      <ListaDeDeudas tipo={tipo} estado={estado} programar={puedeProgramar ? setAProgramar : undefined} />
      <HojaDeDeudaNueva abierto={nueva} tipo={tipo} alCerrar={() => setNueva(false)} />
      <HojaProgramarPago abierto={aProgramar !== null} deuda={aProgramar ? aDeudaParaPagar(aProgramar) : null} alCerrar={() => setAProgramar(null)} />
    </div>
  );
}
