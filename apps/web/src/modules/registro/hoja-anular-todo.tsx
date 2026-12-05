import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { formatearSoles, type DeudaConAbonosDto, type PedidoDeListaDto } from '@capaz/shared';
import { clienteDeConsultas } from '../../shared/api/cliente-de-consultas.ts';
import { datosOError } from '../../shared/api/consultas.ts';
import { puedeEscribirEn } from '../../shared/sesion/acceso.ts';
import { puede } from '../../shared/sesion/sesion.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoTextarea } from '../../shared/ui/campo-textarea.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { resolverAccion } from './acciones.ts';
import { anularDeudaConPagos, buscarPedido, cancelarPedidoDeLaDeuda, verDeuda } from './api.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { CuentaYMedio, Monto } from './detalle-de-movimiento.tsx';
import { formatearDia, validarMotivo } from './logica.ts';
import { situacionDelPedido, textoDeAnularTodo } from './logica-anular-todo.ts';
import { pedidoDeLaDeuda } from './logica-trabajos.ts';

// «Anular todo»: de una vez los pagos y la deuda (en el servidor, todo o nada) y, si la persona lo marca, el pedido.

function usePuedeCancelarPedidos(): boolean {
  const yo = useYo();
  return !!yo && puedeEscribirEn(yo, 'ordenes') && puede(yo, 'ordenes:cancelar');
}

/** El pedido de la deuda, si nació de uno y se puede leer. */
function usePedido(id: string | null): PedidoDeListaDto | null {
  const consulta = useQuery({
    queryKey: [...CLAVE_REGISTRO, 'pedido-de-deuda', id],
    queryFn: async () => datosOError(await buscarPedido(id ?? '')).items[0] ?? null,
    enabled: id !== null,
  });
  return consulta.data ?? null;
}

function LoQueSeAnula({ d }: { d: DeudaConAbonosDto }) {
  const pagos = d.abonos.filter((a) => a.estado === 'activo');
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-texto-suave">
        Se anula la deuda {d.codigo} de {formatearSoles(d.totalCentimos)} ({d.contactoNombre}){pagos.length > 0 ? ' y estos pagos:' : '.'}
      </p>
      <ul className="flex flex-col divide-y divide-borde rounded-control border border-borde empty:hidden">
        {pagos.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
            <span className="flex flex-col">
              <span className="font-medium">{formatearDia(m.fecha)}</span>
              <span className="text-xs text-texto-suave">{m.codigo}</span>
            </span>
            <span className="text-sm"><CuentaYMedio m={m} /></span>
            <Monto m={m} />
          </li>
        ))}
      </ul>
      <p className="text-sm font-medium text-aviso">No se puede deshacer.</p>
    </div>
  );
}

function CasillaDePedido({ pedido, marcada, alCambiar }: { pedido: PedidoDeListaDto; marcada: boolean; alCambiar: (v: boolean) => void }) {
  const id = useId();
  const situacion = situacionDelPedido(pedido, usePuedeCancelarPedidos());
  if (!situacion.cancelable) return <p className="text-sm text-texto-suave">{situacion.texto}</p>;
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" checked={marcada} onChange={(e) => alCambiar(e.target.checked)} className="mt-1 size-5 shrink-0 cursor-pointer accent-accion" />
      <label htmlFor={id} className="cursor-pointer font-medium text-texto">{situacion.texto}</label>
    </div>
  );
}

function Formulario({ d, alCerrar }: { d: DeudaConAbonosDto; alCerrar: () => void }) {
  const pedido = usePedido(pedidoDeLaDeuda(d));
  const [motivo, setMotivo] = useState('');
  const [conPedido, setConPedido] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    const falta = validarMotivo(motivo);
    setError(falta);
    if (falta) return;
    setEnviando(true);
    const anulada = await resolverAccion(await anularDeudaConPagos(d.id, motivo.trim()), `${d.codigo} anulada con sus pagos.`);
    if (anulada && conPedido && pedido) {
      await resolverAccion(await cancelarPedidoDeLaDeuda(pedido.id, motivo.trim()), `Pedido ${pedido.codigo} cancelado.`);
      await clienteDeConsultas.invalidateQueries();
    }
    setEnviando(false);
    if (anulada) alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      <LoQueSeAnula d={d} />
      {pedido ? <CasillaDePedido pedido={pedido} marcada={conPedido} alCambiar={setConPedido} /> : null}
      <CampoTextarea etiqueta="Motivo de la anulación" filas={2} maxLength={300} value={motivo} error={error} onChange={(e) => setMotivo(e.target.value)} />
      <div className="flex flex-wrap justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton type="submit" variante="peligro" cargando={enviando}>{textoDeAnularTodo(d.abonos.filter((a) => a.estado === 'activo').length)}</Boton>
      </div>
    </form>
  );
}

function Contenido({ deudaId, alCerrar }: { deudaId: string; alCerrar: () => void }) {
  const deuda = useQuery({ queryKey: [...CLAVE_REGISTRO, 'deuda', deudaId], queryFn: async () => datosOError(await verDeuda(deudaId)) });
  return (
    <HojaInferior abierto alCerrar={alCerrar} titulo="Anular todo">
      {deuda.isPending ? <Esqueleto className="h-32" /> : null}
      {deuda.isError ? <p role="alert" className="text-sm font-medium text-peligro">{deuda.error.message}</p> : null}
      {deuda.data ? <Formulario d={deuda.data} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}

/** Se monta solo cuando hay una deuda que anular entera. */
export function HojaParaAnularTodo({ deudaId, alCerrar }: { deudaId: string | null; alCerrar: () => void }) {
  return deudaId ? <Contenido key={deudaId} deudaId={deudaId} alCerrar={alCerrar} /> : null;
}
