import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Boton } from '../../shared/ui/boton.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { listarPreciosDeProveedor } from './api-precios.ts';
import { datosOError } from './api.ts';
import { CLAVE_PRODUCTOS } from './claves.ts';
import { HojaPrecio, type AperturaDePrecio } from './hoja-precio.tsx';
import { ListaDePrecios } from './lista-de-precios.tsx';

type Props = { producto: { id: string; nombre: string; unidad: string }; puedeEditar: boolean };

/** Lo que cobra cada proveedor por este producto, en su ficha. */
export function SeccionPrecios({ producto, puedeEditar }: Props) {
  const [historial, setHistorial] = useState(false);
  const [apertura, setApertura] = useState<AperturaDePrecio | null>(null);
  const consulta = useQuery({
    queryKey: [...CLAVE_PRODUCTOS, 'precios-de', producto.id, historial],
    queryFn: async () => datosOError(await listarPreciosDeProveedor({ productoId: producto.id, incluirHistorial: historial })),
  });
  if (consulta.isPending) return <Esqueleto className="h-16" />;
  if (consulta.isError) return <p role="alert" className="text-sm text-peligro">{consulta.error.message}</p>;
  return (
    <div className="flex flex-col gap-3">
      <ListaDePrecios
        precios={consulta.data.items}
        conProducto={false}
        conEstado={historial}
        {...(puedeEditar && { alAbrir: (p) => (p.estado === 'anulado' ? undefined : setApertura({ precio: p })) })}
        vacio={<p className="text-sm text-texto-suave">Todavía no anotaste el precio de ningún proveedor.</p>}
      />
      <div className="flex flex-wrap gap-2">
        {puedeEditar ? <Boton onClick={() => setApertura({ producto })}>Anotar precio</Boton> : null}
        <Boton variante="fantasma" onClick={() => setHistorial((h) => !h)}>{historial ? 'Ocultar historial' : 'Ver historial'}</Boton>
      </div>
      <HojaPrecio apertura={apertura} alCerrar={() => setApertura(null)} />
    </div>
  );
}
