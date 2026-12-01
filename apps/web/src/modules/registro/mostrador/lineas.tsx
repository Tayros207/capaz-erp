import { Minus, Plus, X } from 'lucide-react';
import { formatearCantidad } from '../../../shared/formato/milesimas.ts';
import { formatearSoles } from '../../../shared/formato/soles.ts';
import { CLASES_DE_CONTROL } from '../../../shared/ui/campo-comun.ts';
import { CampoPrecio } from '../../../shared/ui/campo-precio.tsx';
import { unir } from '../../../shared/ui/unir.ts';
import { cambiarCantidad, cambiarPrecio, cuentaDelCarrito, type Linea } from './logica.ts';

const REDONDO = 'grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-borde bg-superficie text-texto hover:border-borde-fuerte';

type Props = { carrito: readonly Linea[]; alCambiar: (c: Linea[]) => void };

function Fila({ l, subtotal, carrito, alCambiar }: Props & { l: Linea; subtotal: number }) {
  const libre = l.productoId === null;
  const nombre = l.descripcion || 'la línea';
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start justify-between gap-2">
        {libre ? (
          <input aria-label="Qué vendes" autoFocus maxLength={300} value={l.descripcion} placeholder="Qué vendes"
            onChange={(e) => alCambiar(carrito.map((x) => (x.clave === l.clave ? { ...x, descripcion: e.target.value } : x)))}
            className={unir(CLASES_DE_CONTROL, 'min-w-0 flex-1 border-borde-fuerte')} />
        ) : (
          <span className="min-w-0 font-medium break-words text-texto">{l.descripcion}</span>
        )}
        <button type="button" aria-label={`Quitar ${nombre}`} onClick={() => alCambiar(cambiarCantidad(carrito, l.clave, 0))} className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-control text-texto-suave hover:text-peligro">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex items-center gap-2" role="group" aria-label={`Cantidad de ${nombre}`}>
          <button type="button" aria-label="Uno menos" onClick={() => alCambiar(cambiarCantidad(carrito, l.clave, l.cantidadMilesimas - 1000))} className={REDONDO}><Minus aria-hidden className="size-4" /></button>
          <span className="min-w-8 text-center font-semibold tabular-nums">{formatearCantidad(l.cantidadMilesimas)}</span>
          <button type="button" aria-label="Uno más" onClick={() => alCambiar(cambiarCantidad(carrito, l.clave, l.cantidadMilesimas + 1000))} className={REDONDO}><Plus aria-hidden className="size-4" /></button>
        </div>
        <div className="w-28">
          <CampoPrecio etiqueta="Precio" valor={l.precioUnitarioMilesimas || null} alCambiar={(v) => alCambiar(cambiarPrecio(carrito, l.clave, v ?? 0))} />
        </div>
        <span className="min-w-20 text-right font-semibold tabular-nums">{formatearSoles(subtotal)}</span>
      </div>
    </li>
  );
}

export function LineasDelMostrador({ carrito, alCambiar }: Props) {
  if (carrito.length === 0) return <p className="py-6 text-center text-sm text-texto-suave">Toca un producto para empezar la cuenta.</p>;
  const { lineas } = cuentaDelCarrito(carrito);
  return (
    <ul className="flex list-none flex-col divide-y divide-borde p-0">
      {carrito.map((l, i) => <Fila key={l.clave} l={l} subtotal={lineas[i]!.subtotalCentimos} carrito={carrito} alCambiar={alCambiar} />)}
    </ul>
  );
}
