import { useState } from 'react';
import type { FilaDePagoDto, VariosPagadosDto } from '@capaz/shared';
import { notificar } from '../../shared/ui/notificar.ts';
import { refrescarPersonal } from './acciones.ts';
import { pagarAVarios } from './api-pagos.ts';
import { mensajeDeRechazo } from './logica.ts';
import { idsElegibles, sePuedeElegir, totalDeElegidos } from './logica-pagos-control.ts';
import type { SeleccionDeTarjeta } from './tarjeta-de-pago.tsx';

// Pagar a varios de un toque: se eligen las personas, se ve el total y el servidor pide confirmación antes de marcar.
// A cada una se le paga lo que ya se ve en su tarjeta, por su medio habitual. Si una falla, no se paga a ninguna.

/** El modo «elegir a quién pagar»: quiénes están marcados, el total y el envío. */
export function usePagarAVarios(filas: readonly FilaDePagoDto[]) {
  const [elegidos, setElegidos] = useState<ReadonlySet<string> | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<VariosPagadosDto | null>(null);
  const todos = idsElegibles(filas);
  const total = totalDeElegidos(filas, elegidos ?? new Set());

  function seleccionDe(f: FilaDePagoDto): SeleccionDeTarjeta | null {
    if (!elegidos) return null;
    const id = f.colaboradorId;
    return { elegible: sePuedeElegir(f), elegida: elegidos.has(id), alAlternar: () => setElegidos(new Set(elegidos.has(id) ? [...elegidos].filter((x) => x !== id) : [...elegidos, id])) };
  }

  async function pagar() {
    const ids = todos.filter((id) => elegidos?.has(id));
    if (ids.length === 0) return;
    setEnviando(true);
    const r = await pagarAVarios(ids);
    setEnviando(false);
    if ('cancelada' in r) return;
    if (r.ok && 'datos' in r) {
      setResultado(r.datos);
      setElegidos(null);
    } else if ('error' in r) notificar(mensajeDeRechazo(r.error.codigo, r.error.mensaje), 'error');
    await refrescarPersonal();
  }

  return {
    activo: elegidos !== null,
    hayAQuien: todos.length > 0,
    total,
    enviando,
    resultado,
    todosElegidos: total.personas === todos.length,
    seleccionDe,
    empezar: () => setElegidos(new Set(todos)),
    cancelar: () => setElegidos(null),
    alternarTodos: () => setElegidos(new Set(total.personas === todos.length ? [] : todos)),
    pagar,
    cerrarResultado: () => setResultado(null),
  };
}

export type PagarAVarios = ReturnType<typeof usePagarAVarios>;
