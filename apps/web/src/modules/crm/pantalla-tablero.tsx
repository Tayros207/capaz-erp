import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { OportunidadDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { CargarMas } from '../../shared/ui/datos/cargar-mas.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Tablero } from '../../shared/ui/tablero.tsx';
import type { Arrastre } from '../../shared/ui/use-arrastre.ts';
import { CLAVE_CRM, ganarOportunidad, listarOportunidades, moverOportunidad } from './api.ts';
import { useEscribir } from './acciones.ts';
import { useEtapas } from './consultas.ts';
import { HojaNuevaOportunidad } from './hoja-nueva-oportunidad.tsx';
import { HojaPerdida } from './hoja-perdida.tsx';
import { columnasDelTablero } from './logica.ts';
import { MarcoCrm } from './marco.tsx';
import { usePermisosCrm } from './permisos.ts';
import { TarjetaOportunidad } from './tarjeta-oportunidad.tsx';

/** Soltar una venta en una etapa la mueve; en «Ganada» o «Perdida», la cierra. */
function arrastreDeVentas(editar: boolean, mover: (o: OportunidadDto, columna: string) => void): Arrastre<OportunidadDto> {
  return { puedeArrastrar: () => editar, puedeSoltar: (o, columna) => o.etapaId !== columna, alSoltar: mover };
}

const CIERRES = [
  { id: 'ganar', titulo: 'Ganada', resumen: 'Suelta aquí si aceptó', filas: [] as OportunidadDto[] },
  { id: 'perder', titulo: 'Perdida', resumen: 'Suelta aquí si no', filas: [] as OportunidadDto[] },
];

/** Las ventas por cerrar, una columna por etapa con cantidad y monto, y dónde soltarlas al terminar. */
export function PantallaTablero() {
  const { editar } = usePermisosCrm();
  const navegar = useNavigate();
  const [nueva, setNueva] = useState(false);
  const [perdiendo, setPerdiendo] = useState<OportunidadDto | null>(null);
  const escribir = useEscribir();
  const mover = (o: OportunidadDto, columna: string) => {
    if (columna === 'perder') return setPerdiendo(o);
    if (columna === 'ganar') return void escribir(ganarOportunidad(o.id), '¡Venta ganada!');
    void escribir(moverOportunidad(o.id, columna), 'Venta movida.');
  };
  const etapas = useEtapas();
  const abiertas = useInfiniteQuery({
    queryKey: [...CLAVE_CRM, 'tablero'],
    queryFn: async ({ pageParam }) => datosOError(await listarOportunidades({ estado: 'abiertas', limite: 100, ...(pageParam && { cursor: pageParam }) })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
  });
  const filas = abiertas.data?.pages.flatMap((p) => p.items) ?? [];
  const nuevaBoton = editar ? <Boton variante="primario" icono="mas" onClick={() => setNueva(true)}>Anotar venta posible</Boton> : undefined;

  let cuerpo;
  if (etapas.isPending || abiertas.isPending) {
    cuerpo = <div aria-busy="true" aria-label="Cargando el tablero" className="grid gap-2 sm:grid-cols-3"><Esqueleto className="h-40" /><Esqueleto className="h-40" /><Esqueleto className="h-40" /></div>;
  } else if (etapas.isError || abiertas.isError) {
    cuerpo = <EstadoVacio titulo="No pudimos cargar el tablero" descripcion={(etapas.error ?? abiertas.error)?.message} icono="caja" accion={<Boton onClick={() => { void etapas.refetch(); void abiertas.refetch(); }}>Reintentar</Boton>} />;
  } else if (etapas.data.length === 0) {
    cuerpo = <EstadoVacio titulo="Todavía no está preparado" descripcion="Pide a quien administra tu empresa que entre una vez al CRM para crear las etapas." icono="caja" />;
  } else {
    cuerpo = (
      <>
        <Tablero
          etiqueta="Ventas por etapa"
          columnas={[...columnasDelTablero(etapas.data, filas), ...(editar ? CIERRES : [])]}
          arrastre={arrastreDeVentas(editar, mover)}
          clave={(o) => o.id}
          tarjeta={(o) => <TarjetaOportunidad o={o} etapas={etapas.data} editar={editar} alPerder={setPerdiendo} />}
          vacio="Nada en esta etapa"
        />
        <CargarMas cursor={abiertas.hasNextPage ? (abiertas.data.pages.at(-1)?.siguiente ?? null) : null} cargando={abiertas.isFetchingNextPage} onCargar={() => void abiertas.fetchNextPage()} resumen={`${filas.length} abiertas`} />
      </>
    );
  }

  return (
    <MarcoCrm>
      <EncabezadoDePagina titulo="Ventas por cerrar" accionPrincipal={nuevaBoton} />
      {cuerpo}
      <HojaNuevaOportunidad abierto={nueva} alCerrar={() => setNueva(false)} alCrear={(id) => void navegar(`/m/crm/oportunidades/${id}`)} />
      <HojaPerdida oportunidad={perdiendo} alCerrar={() => setPerdiendo(null)} />
    </MarcoCrm>
  );
}
