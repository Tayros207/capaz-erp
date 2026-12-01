import type { PedidoCompletoDto } from '@capaz/shared';
import { formularioDesde, type FormularioDePedido } from './logica.ts';

/** Un pedido nuevo con lo mismo que otro: líneas con claves nuevas y sin fecha, notas ni responsable del anterior. */
export function copiaDe(p: PedidoCompletoDto): FormularioDePedido {
  const base = formularioDesde(p);
  return { ...base, entregaEl: '', responsableId: '', notas: '', lineas: base.lineas.map((l) => ({ ...l, clave: crypto.randomUUID() })) };
}
