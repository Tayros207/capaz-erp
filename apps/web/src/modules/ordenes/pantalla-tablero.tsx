import { useQuery } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { AVANCES_DE_PEDIDO, type PedidoDeListaDto } from '@capaz/shared';
import { ZONA_POR_DEFECTO } from '../../shared/formato/fechas.ts';
import { formatearSoles } from '../../shared/formato/soles.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { MenuDeAcciones } from '../../shared/ui/datos/menu-de-acciones.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { Tablero } from '../../shared/ui/tablero.tsx';
import type { Arrastre } from '../../shared/ui/use-arrastre.ts';
import { enviarPorWhatsApp } from './acciones-documentos.ts';
import { aplicarPaso, cargarAbiertos, usePermisosDePedidos } from './acciones.ts';
import { CLAVE_PEDIDOS } from './claves.ts';
import { mensajeDePedidoListo } from './documentos.ts';
import { columnasDeTablero, diaEnZona, pasoDeUnToque, pasosPermitidos, siguientePaso, textoDelTrabajo, type Paso } from './logica.ts';
import { Cargando, SeccionesDePedidos } from './marco.tsx';
import { plazoDe, porUrgencia } from './plazo.ts';

type PropsDeTarjeta = { pedido: PedidoDeListaDto; hoy: string; puedeEditar: boolean; alAbrir: () => void };

/** Avanzar el trabajo sin abrirlo ni buscar el menú. */
function BotonDeAvance({ pedido }: { pedido: PedidoDeListaDto }) {
  const [enviando, setEnviando] = useState(false);
  const paso = pasoDeUnToque(pedido.estado);
  if (!paso) return null;
  const avanzar = async () => {
    setEnviando(true);
    await aplicarPaso(pedido.id, paso);
    setEnviando(false);
  };
  return <Boton cargando={enviando} aria-label={`${paso.texto}: ${pedido.codigo} de ${pedido.clienteNombre}`} onClick={() => void avanzar()}>{paso.texto}</Boton>;
}

function Tarjeta({ pedido, hoy, puedeEditar, alAbrir }: PropsDeTarjeta) {
  const confirmar = siguientePaso(pedido.estado);
  const pasos: Paso[] = puedeEditar ? (confirmar?.tipo === 'confirmar' ? [confirmar] : pasosPermitidos(pedido.estado)) : [];
  const plazo = plazoDe(pedido.entregaEl, hoy);
  const trabajo = textoDelTrabajo(pedido);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={alAbrir} className="flex min-w-0 cursor-pointer flex-col text-left">
          <span className="font-semibold break-words text-texto">{pedido.clienteNombre}</span>
          {trabajo ? <span className="line-clamp-2 text-sm break-words text-texto">{trabajo}</span> : null}
          {pedido.trabajo?.ficha ? <span className="line-clamp-2 text-xs break-words text-texto-suave">{pedido.trabajo.ficha}</span> : null}
          <span className="font-semibold whitespace-nowrap text-texto tabular-nums">{formatearSoles(pedido.totalCentimos)}</span>
          <span className="text-xs break-words text-texto-suave">{pedido.codigo}</span>
        </button>
        <MenuDeAcciones
          etiqueta={`Acciones de ${pedido.codigo} de ${pedido.clienteNombre}`}
          acciones={[{ etiqueta: 'Abrir pedido', onSeleccionar: alAbrir }, ...pasos.map((p) => ({ etiqueta: p.texto, onSeleccionar: () => void aplicarPaso(pedido.id, p) }))]}
        />
      </div>
      <span><Insignia tono={plazo.tono}>{plazo.texto}</Insignia></span>
      {puedeEditar ? <BotonDeAvance pedido={pedido} /> : null}
      {pedido.estado === 'listo' ? (
        <Boton aria-label={`Avisar a ${pedido.clienteNombre} que está listo`} onClick={() => void enviarPorWhatsApp(pedido, mensajeDePedidoListo(pedido))}>
          <MessageCircle aria-hidden className="size-4" />Avisar
        </Boton>
      ) : null}
    </div>
  );
}

/** Arrastrar solo hace los pasos que el pedido permite; confirmar un borrador no se hace arrastrando (da número y cobro). */
function arrastreDePedidos(editar: boolean): Arrastre<PedidoDeListaDto> {
  const destinos = (p: PedidoDeListaDto): readonly string[] => AVANCES_DE_PEDIDO[p.estado];
  return {
    puedeArrastrar: (p) => editar && destinos(p).length > 0,
    puedeSoltar: (p, columna) => destinos(p).includes(columna),
    alSoltar: (p, columna) => {
      const paso = pasosPermitidos(p.estado).find((x) => x.tipo === 'estado' && x.estado === columna);
      if (paso) void aplicarPaso(p.id, paso);
    },
  };
}

/** El taller de un vistazo: una columna por etapa, lo más urgente arriba, y se arrastra para avanzar. */
export function PantallaTableroDePedidos() {
  const navegar = useNavigate();
  const { editar } = usePermisosDePedidos();
  const [hoy] = useState(() => diaEnZona(new Date(), ZONA_POR_DEFECTO));
  const abiertos = useQuery({ queryKey: [...CLAVE_PEDIDOS, 'abiertos'], queryFn: () => cargarAbiertos() });
  // «Entregado» no es una columna de abiertos: se agrega vacía para poder soltar ahí lo que se entrega.
  const columnas = (pedidos: PedidoDeListaDto[]) => [...columnasDeTablero([...pedidos].sort(porUrgencia)), { id: 'entregado', titulo: 'Entregado', resumen: 'Suelta aquí lo que entregaste', filas: [] as PedidoDeListaDto[] }];

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo="Tablero del taller" accionPrincipal={editar ? <Boton variante="primario" icono="mas" onClick={() => void navegar('/m/ordenes/nuevo')}>Nuevo pedido</Boton> : undefined} />
      <SeccionesDePedidos />
      {abiertos.isPending ? (
        <Cargando etiqueta="Cargando pedidos" />
      ) : abiertos.isError ? (
        <EstadoVacio titulo="No pudimos cargar los pedidos" descripcion={abiertos.error.message} icono="caja" accion={<Boton onClick={() => void abiertos.refetch()}>Reintentar</Boton>} />
      ) : (
        <>
          {abiertos.data.hayMas ? <p role="status" className="text-sm text-texto-suave">Hay más de 500 pedidos abiertos: aquí se ven los más recientes.</p> : null}
          <Tablero
            etiqueta="Pedidos abiertos por estado"
            columnas={columnas(abiertos.data.items)}
            clave={(p: PedidoDeListaDto) => p.id}
            tarjeta={(p) => <Tarjeta pedido={p} hoy={hoy} puedeEditar={editar} alAbrir={() => void navegar(`/m/ordenes/${p.id}`)} />}
            vacio="Nada en esta etapa"
            arrastre={arrastreDePedidos(editar)}
          />
        </>
      )}
    </div>
  );
}
