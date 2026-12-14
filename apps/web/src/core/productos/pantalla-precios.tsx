import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { PrecioDeProveedorDto } from '@capaz/shared';
import { puede } from '../../shared/sesion/sesion.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { BarraDeBusqueda } from '../../shared/ui/datos/barra-de-busqueda.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { listarPreciosDeProveedor } from './api-precios.ts';
import { datosOError } from './api.ts';
import { CLAVE_PRODUCTOS } from './claves.ts';
import { HojaPrecio, type AperturaDePrecio } from './hoja-precio.tsx';
import { ListaDePrecios } from './lista-de-precios.tsx';
import { useRetardo } from './use-retardo.ts';

type Vista = 'vigentes' | 'historial';
const VISTAS: ReadonlyArray<{ valor: Vista; texto: string }> = [{ valor: 'vigentes', texto: 'Vigentes' }, { valor: 'historial', texto: 'Con historial' }];

type PropsDeResultados = { buscar: string; historial: boolean; anotar: ReactNode; alAbrir: ((p: PrecioDeProveedorDto) => void) | undefined };

function Resultados({ buscar, historial, anotar, alAbrir }: PropsDeResultados) {
  const consulta = useQuery({
    queryKey: [...CLAVE_PRODUCTOS, 'precios', buscar, historial],
    queryFn: async () => datosOError(await listarPreciosDeProveedor({ ...(buscar && { buscar }), incluirHistorial: historial })),
  });
  if (consulta.isPending) {
    return (
      <div aria-busy="true" aria-label="Cargando precios" className="flex flex-col gap-2">
        <Esqueleto className="h-12" />
        <Esqueleto className="h-12" />
      </div>
    );
  }
  if (consulta.isError) {
    return <EstadoVacio titulo="No pudimos cargar los precios" descripcion={consulta.error.message} icono="caja" accion={<Boton onClick={() => void consulta.refetch()}>Reintentar</Boton>} />;
  }
  const vacio = (
    <EstadoVacio
      titulo={buscar ? 'Ningún precio coincide' : 'Todavía no hay precios'}
      descripcion={buscar ? 'Prueba con otra palabra.' : 'Anota lo que te cobra cada proveedor por tu papel y tus servicios.'}
      icono="caja"
      accion={anotar}
    />
  );
  return (
    <>
      <ListaDePrecios precios={consulta.data.items} conProducto conEstado={historial} {...(alAbrir && { alAbrir })} vacio={vacio} />
      {consulta.data.truncado ? <p className="text-sm text-texto-suave">Se muestran los primeros 500. Busca para ver el resto.</p> : null}
    </>
  );
}

/** Todos los precios de compra, para buscar y comparar proveedores. */
export function PantallaPreciosDeProveedor() {
  const yo = useYo();
  const [texto, setTexto] = useState('');
  const [vista, setVista] = useState<Vista>('vigentes');
  const [apertura, setApertura] = useState<AperturaDePrecio | null>(null);
  const buscar = useRetardo(texto.trim(), 300);
  const puedeEditar = !!yo && puede(yo, 'productos:editar');
  const anotar = puedeEditar ? <Boton variante="primario" icono="mas" onClick={() => setApertura({ producto: null })}>Anotar precio</Boton> : undefined;
  const abrir = (p: PrecioDeProveedorDto) => (p.estado === 'anulado' ? undefined : setApertura({ precio: p }));

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo="Precios de proveedores" migas={[{ texto: 'Productos', a: '/productos' }, { texto: 'Precios de proveedores' }]} accionPrincipal={anotar} />
      <div className="flex flex-col gap-3">
        <BarraDeBusqueda valor={texto} onCambio={setTexto} etiqueta="Buscar precios" placeholder="Producto, proveedor o código…" />
        <ChipsDeFiltro etiqueta="Mostrar" valor={vista} alCambiar={setVista} opciones={VISTAS} />
      </div>
      <Resultados buscar={buscar} historial={vista === 'historial'} anotar={anotar} alAbrir={puedeEditar ? abrir : undefined} />
      <HojaPrecio apertura={apertura} alCerrar={() => setApertura(null)} />
    </div>
  );
}
