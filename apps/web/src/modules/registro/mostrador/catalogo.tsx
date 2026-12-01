import { useQuery } from '@tanstack/react-query';
import { PencilLine, Search } from 'lucide-react';
import { useState } from 'react';
import type { ProductoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { milesimasATexto } from '../../../shared/formato/milesimas.ts';
import { CLASES_DE_CONTROL } from '../../../shared/ui/campo-comun.ts';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { unir } from '../../../shared/ui/unir.ts';
import { useRetardo } from '../../../core/clientes/use-retardo.ts';
import { buscarProductosParaLinea } from '../api.ts';

const FICHA = 'flex min-h-24 cursor-pointer flex-col justify-between gap-1 rounded-tarjeta border border-borde bg-superficie p-3 text-left shadow-sutil transition duration-150 hover:border-accion hover:shadow-tarjeta active:scale-[0.98]';

/** Los productos como botones grandes: se toca y entra a la cuenta. */
export function Catalogo({ alElegir, alLibre }: { alElegir: (p: ProductoDto) => void; alLibre: () => void }) {
  const [texto, setTexto] = useState('');
  const consulta = useRetardo(texto.trim(), 250);
  const q = useQuery({
    queryKey: ['mostrador', 'productos', consulta],
    queryFn: async () => (consulta ? buscarProductosParaLinea(consulta) : datosOError(await llamar('productos_listar', { estado: 'activos', limite: 24 })).items),
    staleTime: 30_000,
  });
  return (
    <section aria-label="Productos" className="flex flex-col gap-3">
      <label className="relative flex items-center">
        <span className="sr-only">Buscar un producto</span>
        <Search aria-hidden className="pointer-events-none absolute left-3 size-4 text-texto-suave" />
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar un producto…" className={unir(CLASES_DE_CONTROL, 'w-full border-borde-fuerte pl-9')} />
      </label>
      <ul className="grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3 xl:grid-cols-4">
        <li className="flex">
          <button type="button" onClick={alLibre} className={unir(FICHA, 'flex-1 border-dashed border-borde-fuerte')}>
            <PencilLine aria-hidden className="size-5 text-texto-suave" />
            <span className="font-semibold text-texto">Otra cosa</span>
            <span className="text-xs text-texto-suave">Escribes qué y cuánto</span>
          </button>
        </li>
        {q.data?.map((p) => (
          <li key={p.id} className="flex">
            <button type="button" onClick={() => alElegir(p)} className={unir(FICHA, 'flex-1')}>
              <span className="line-clamp-3 text-sm font-semibold break-words text-texto">{p.nombre}</span>
              <span className="text-sm text-texto-suave tabular-nums">S/ {milesimasATexto(p.precioUnitarioMilesimas)} <span className="text-xs">por {p.unidad}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {q.isPending ? <Esqueleto className="h-24" /> : null}
      {q.isError ? <p role="alert" className="text-sm text-peligro">No pudimos cargar los productos: {q.error.message}</p> : null}
      {q.data?.length === 0 ? <p className="text-sm text-texto-suave">{consulta ? 'Ningún producto se parece a eso.' : 'Aún no tienes productos: usa «Otra cosa» o créalos en Productos.'}</p> : null}
    </section>
  );
}
