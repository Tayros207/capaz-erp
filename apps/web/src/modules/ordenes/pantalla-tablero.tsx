import { Settings } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { EtapaDePedidoDto, PedidoDeListaDto } from '@capaz/shared';
import { ZONA_POR_DEFECTO } from '../../shared/formato/fechas.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Tablero } from '../../shared/ui/tablero.tsx';
import type { Arrastre } from '../../shared/ui/use-arrastre.ts';
import { useDiaDeHoy, useEquipo, useProduccion } from './acciones-produccion.ts';
import { usePermisosDePedidos } from './acciones.ts';
import { FiltrosDeProduccion } from './filtros-de-produccion.tsx';
import { columnasDeProduccion, destinosDeMovimiento, etapasDelTablero, hayFiltros, nombreDeResponsable, puedeMoverAEtapa, SIN_FILTROS, type FiltrosDeProduccion as Filtros } from './logica-produccion.ts';
import { Cargando, SeccionesDePedidos } from './marco.tsx';
import { TarjetaDeProduccion } from './tarjeta-de-produccion.tsx';

/** Arrastrar lleva el pedido a la etapa de la columna; el servidor decide si se puede y, si no, la tarjeta vuelve con el motivo. */
function arrastreDeProduccion(editar: boolean, etapas: readonly EtapaDePedidoDto[], mover: (p: PedidoDeListaDto, destino: EtapaDePedidoDto) => Promise<boolean>): Arrastre<PedidoDeListaDto> {
  return {
    puedeArrastrar: (p) => editar && destinosDeMovimiento(p, etapas).length > 0,
    puedeSoltar: (p, columnaId) => puedeMoverAEtapa(p, columnaId, etapas),
    alSoltar: (p, columnaId) => {
      const destino = etapas.find((e) => e.id === columnaId);
      if (destino) void mover(p, destino);
    },
  };
}

function AvisosDelTablero({ hayMas, hayFiltrosPuestos, ocultas }: { hayMas: boolean; hayFiltrosPuestos: boolean; ocultas: number }) {
  return (
    <>
      {hayMas ? <p role="status" className="text-sm text-texto-suave">Hay más de 500 pedidos abiertos: aquí se ven los más recientes.</p> : null}
      {hayFiltrosPuestos ? <p role="status" className="text-sm text-texto-suave">Con los filtros puestos se ven {ocultas === 1 ? '1 pedido' : `${ocultas} pedidos`}.</p> : null}
      <p className="text-sm text-texto-suave">En «Entregado» se ven los pedidos de los últimos 7 días.</p>
    </>
  );
}

type PropsDelTablero = { etapas: EtapaDePedidoDto[]; pedidos: PedidoDeListaDto[]; hayMas: boolean; hoy: string; mover: (p: PedidoDeListaDto, destino: EtapaDePedidoDto) => Promise<boolean> };

function TableroDeProduccion({ etapas, pedidos, hayMas, hoy, mover }: PropsDelTablero) {
  const navegar = useNavigate();
  const yo = useYo();
  const equipo = useEquipo();
  const { editar } = usePermisosDePedidos();
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS);
  const columnas = useMemo(() => columnasDeProduccion(etapas, pedidos, { hoy, zona: ZONA_POR_DEFECTO, filtros }), [etapas, pedidos, hoy, filtros]);
  const visibles = columnas.reduce((n, c) => n + c.filas.length, 0);
  const activas = etapasDelTablero(etapas);

  return (
    <>
      <FiltrosDeProduccion filtros={filtros} alCambiar={setFiltros} equipo={equipo} yoId={yo?.usuario.id ?? null} />
      <AvisosDelTablero hayMas={hayMas} hayFiltrosPuestos={hayFiltros(filtros)} ocultas={visibles} />
      <Tablero
        etiqueta="Pedidos por etapa de producción"
        columnas={columnas}
        clave={(p: PedidoDeListaDto) => p.id}
        tarjeta={(p) => (
          <TarjetaDeProduccion
            pedido={p} hoy={hoy} puedeEditar={editar} destinos={destinosDeMovimiento(p, activas)} responsable={nombreDeResponsable(p.responsableId, equipo)}
            alAbrir={() => void navegar(`/m/ordenes/${p.id}`)} alMover={(d) => void mover(p, d)}
          />
        )}
        vacio="Nada en esta etapa"
        arrastre={arrastreDeProduccion(editar, activas, mover)}
      />
    </>
  );
}

/** El taller de un vistazo: una columna por etapa de producción, lo más urgente arriba. Se arrastra, o se usa «Mover a…», para avanzar. */
export function PantallaTableroDePedidos() {
  const navegar = useNavigate();
  const { editar, configurar } = usePermisosDePedidos();
  const hoy = useDiaDeHoy();
  const { etapas, pedidos, mover } = useProduccion(hoy);
  const error = etapas.error ?? pedidos.error;

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina
        titulo="Producción"
        accionPrincipal={editar ? <Boton variante="primario" icono="mas" onClick={() => void navegar('/m/ordenes/nuevo')}>Nuevo pedido</Boton> : undefined}
        accionesSecundarias={configurar ? <Boton onClick={() => void navegar('/m/ordenes/etapas')}><Settings aria-hidden className="size-4" />Ajustes de etapas</Boton> : undefined}
      />
      <SeccionesDePedidos />
      {etapas.isPending || pedidos.isPending ? (
        <Cargando etiqueta="Cargando el tablero" />
      ) : error || !etapas.data || !pedidos.data ? (
        <EstadoVacio titulo="No pudimos cargar el tablero" descripcion={error?.message} icono="caja" accion={<Boton onClick={() => { void etapas.refetch(); void pedidos.refetch(); }}>Reintentar</Boton>} />
      ) : (
        <TableroDeProduccion etapas={etapas.data} pedidos={pedidos.data.items} hayMas={pedidos.data.hayMas} hoy={hoy} mover={mover} />
      )}
    </div>
  );
}
