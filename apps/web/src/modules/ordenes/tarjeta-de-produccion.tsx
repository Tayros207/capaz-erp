import { MessageCircle } from 'lucide-react';
import { useState } from 'react';
import type { EtapaDePedidoDto, PedidoDeListaDto } from '@capaz/shared';
import { ZONA_POR_DEFECTO } from '../../shared/formato/fechas.ts';
import { formatearSoles } from '../../shared/formato/soles.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { MenuDeAcciones } from '../../shared/ui/datos/menu-de-acciones.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { enviarPorWhatsApp } from './acciones-documentos.ts';
import { aplicarPaso } from './acciones.ts';
import { mensajeDePedidoListo } from './documentos.ts';
import { pasoDeUnToque, pasosPermitidos, textoDelTrabajo } from './logica.ts';
import { etiquetaDeDestino, plazoDeTarjeta } from './logica-produccion.ts';

type Props = {
  pedido: PedidoDeListaDto;
  hoy: string;
  puedeEditar: boolean;
  /** A qué etapas se puede llevar (vacío = no se mueve). */
  destinos: readonly EtapaDePedidoDto[];
  /** Quién lo lleva, si se sabe su nombre. */
  responsable: string | null;
  alAbrir: () => void;
  alMover: (destino: EtapaDePedidoDto) => void;
};

/** Avanzar el trabajo de estado con un toque, sin abrirlo ni buscar el menú. El servidor deja la etapa coherente con el estado. */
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

function Datos({ pedido, responsable }: Pick<Props, 'pedido' | 'responsable'>) {
  const trabajo = textoDelTrabajo(pedido);
  return (
    <>
      <span className="font-semibold break-words text-texto">{pedido.clienteNombre}</span>
      {trabajo ? <span className="line-clamp-2 text-sm break-words text-texto">{trabajo}</span> : null}
      {pedido.trabajo?.ficha ? <span className="line-clamp-2 text-xs break-words text-texto-suave">{pedido.trabajo.ficha}</span> : null}
      <span className="font-semibold whitespace-nowrap text-texto tabular-nums">{formatearSoles(pedido.totalCentimos)}</span>
      <span className="text-xs break-words text-texto-suave">{pedido.codigo}{responsable ? ` · ${responsable}` : ''}</span>
    </>
  );
}

/** La tarjeta de un pedido en el tablero: lo que hay que hacer, para cuándo, quién lo lleva y en qué etapa va. */
export function TarjetaDeProduccion({ pedido, hoy, puedeEditar, destinos, responsable, alAbrir, alMover }: Props) {
  const plazo = plazoDeTarjeta(pedido, hoy, ZONA_POR_DEFECTO);
  const pasos = puedeEditar ? pasosPermitidos(pedido.estado) : [];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={alAbrir} className="flex min-w-0 cursor-pointer flex-col text-left"><Datos pedido={pedido} responsable={responsable} /></button>
        <MenuDeAcciones
          etiqueta={`Acciones de ${pedido.codigo} de ${pedido.clienteNombre}`}
          acciones={[{ etiqueta: 'Abrir pedido', onSeleccionar: alAbrir }, ...pasos.map((p) => ({ etiqueta: p.texto, onSeleccionar: () => void aplicarPaso(pedido.id, p) }))]}
        />
      </div>
      <span className="flex flex-wrap items-center gap-1.5">
        <Insignia tono={plazo.tono}>{plazo.texto}</Insignia>
        {pedido.etapaNombre ? <Insignia tono="neutro">{`Etapa: ${pedido.etapaNombre}`}</Insignia> : null}
      </span>
      {puedeEditar ? <BotonDeAvance pedido={pedido} /> : null}
      {puedeEditar && destinos.length > 0 ? (
        <MenuDeAcciones
          etiqueta={`Mover ${pedido.codigo} de ${pedido.clienteNombre} a otra etapa`}
          texto="Mover a…"
          acciones={destinos.map((d) => ({ etiqueta: etiquetaDeDestino(d, pedido.estado), onSeleccionar: () => alMover(d) }))}
        />
      ) : null}
      {pedido.estado === 'listo' ? (
        <Boton aria-label={`Avisar a ${pedido.clienteNombre} que está listo`} onClick={() => void enviarPorWhatsApp(pedido, mensajeDePedidoListo(pedido))}>
          <MessageCircle aria-hidden className="size-4" />Avisar
        </Boton>
      ) : null}
    </div>
  );
}
