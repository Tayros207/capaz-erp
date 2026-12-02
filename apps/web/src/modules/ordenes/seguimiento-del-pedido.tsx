import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Share2 } from 'lucide-react';
import { useState } from 'react';
import type { EnlaceDePedidoDto, PedidoCompletoDto } from '@capaz/shared';
import { copiarEnlace } from '../../core/ajustes/usuarios/copiar-enlace.ts';
import { clienteDeConsultas } from '../../shared/api/cliente-de-consultas.ts';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { enviarPorWhatsApp } from './acciones-documentos.ts';
import { generarEnlaceDePedido, listarEnlacesDePedido, revocarEnlaceDePedido } from './api.ts';
import { CLAVE_PEDIDOS } from './claves.ts';
import { mensajeDeSeguimiento, sePuedeCompartir, textoDeEnlace } from './logica-seguimiento.ts';

function EnlaceNuevo({ pedido, url }: { pedido: PedidoCompletoDto; url: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-control border border-accion p-3">
      <p className="text-sm font-medium text-texto">Envíalo o cópialo ahora: por seguridad no se vuelve a mostrar.</p>
      <Campo etiqueta="Enlace para el cliente" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <Boton variante="primario" onClick={() => void enviarPorWhatsApp(pedido, mensajeDeSeguimiento(pedido, url))}><MessageCircle aria-hidden className="size-4" />Enviar por WhatsApp</Boton>
        <Boton onClick={() => void copiarEnlace(url)}>Copiar enlace</Boton>
      </div>
    </div>
  );
}

function FilaDeEnlace({ e, puedeEditar, alCambiar }: { e: EnlaceDePedidoDto; puedeEditar: boolean; alCambiar: () => Promise<void> }) {
  const [ocupado, setOcupado] = useState(false);
  async function desactivar() {
    setOcupado(true);
    const r = await revocarEnlaceDePedido(e.id);
    if ('error' in r) notificar(r.error.mensaje, 'error');
    else notificar('Enlace desactivado: ya no abre nada.', 'exito');
    await alCambiar();
    setOcupado(false);
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-t border-borde py-2">
      <span className="min-w-0 text-sm text-texto">{textoDeEnlace(e)}</span>
      {puedeEditar ? <Boton variante="fantasma" cargando={ocupado} onClick={() => void desactivar()}>Desactivar</Boton> : null}
    </li>
  );
}

/** El cliente ve en qué va su pedido (sin precios) desde un enlace, sin entrar al sistema. */
export function SeguimientoDelPedido({ pedido, puedeEditar }: { pedido: PedidoCompletoDto; puedeEditar: boolean }) {
  const clave = [...CLAVE_PEDIDOS, 'enlaces', pedido.id];
  const lista = useQuery({ queryKey: clave, queryFn: async () => datosOError(await listarEnlacesDePedido(pedido.id)).items });
  const [url, setUrl] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const activos = (lista.data ?? []).filter((e) => e.estado === 'vigente');
  const refrescar = () => clienteDeConsultas.invalidateQueries({ queryKey: clave });

  async function crear() {
    setCreando(true);
    const r = await generarEnlaceDePedido(pedido.id);
    setCreando(false);
    if ('cancelada' in r) return;
    if ('error' in r) return notificar(r.error.mensaje, 'error');
    if (r.ok && 'datos' in r) setUrl(r.datos.url);
    await refrescar();
  }

  const puedeCrear = puedeEditar && sePuedeCompartir(pedido.estado);
  if (!puedeCrear && activos.length === 0) return null;
  return (
    <section aria-label="Seguimiento para el cliente" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="font-titulo font-semibold text-texto">Seguimiento para el cliente</h2>
          <p className="text-sm text-texto-suave">{pedido.estado === 'cancelado' ? 'El enlace que compartiste dice que se canceló. Puedes desactivarlo.' : 'Un enlace donde ve en qué va su pedido y para cuándo es, sin precios.'}</p>
        </div>
        {puedeCrear ? <Boton cargando={creando} onClick={() => void crear()}><Share2 aria-hidden className="size-4" />{activos.length === 0 ? 'Crear enlace' : 'Crear otro enlace'}</Boton> : null}
      </div>
      {url ? <EnlaceNuevo pedido={pedido} url={url} /> : null}
      {activos.length > 0 ? <ul>{activos.map((e) => <FilaDeEnlace key={e.id} e={e} puedeEditar={puedeEditar} alCambiar={async () => { setUrl(null); await refrescar(); }} />)}</ul> : null}
    </section>
  );
}
