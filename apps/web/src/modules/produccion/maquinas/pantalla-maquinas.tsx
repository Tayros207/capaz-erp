import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { MaquinaDeTallerDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { usePermisosDeProduccion } from '../acciones.ts';
import { CLAVE_PRODUCCION } from '../claves.ts';
import { hoyLocal } from '../logica.ts';
import { Cargando } from '../marco.tsx';
import { listarMaquinas } from './api.ts';
import { HojaDeHistorial } from './hoja-historial.tsx';
import { HojaDeMantenimiento } from './hoja-mantenimiento.tsx';
import { HojaDeMaquina } from './hoja-maquina.tsx';
import { HojaDeParada } from './hoja-parada.tsx';
import { ordenarMaquinas } from './logica.ts';
import { TarjetaDeMaquina } from './tarjeta-de-maquina.tsx';

type Abierta = { hoja: 'editar' | 'anotar' | 'parar'; maquina: MaquinaDeTallerDto } | { hoja: 'nueva' } | null;

/** Las máquinas del taller: cuál hay que atender, cuál está parada y qué se les hizo. `?ver=<id>` abre su historial. */
export function PantallaMaquinas() {
  const permisos = usePermisosDeProduccion();
  const [hoy] = useState(hoyLocal);
  const [abierta, setAbierta] = useState<Abierta>(null);
  const [parametros, setParametros] = useSearchParams();
  const ver = parametros.get('ver');
  const lista = useQuery({ queryKey: [...CLAVE_PRODUCCION, 'maquinas'], queryFn: async () => ordenarMaquinas(datosOError(await listarMaquinas()).items) });
  const cerrar = () => setAbierta(null);
  const verHistorial = (id: string | null) => setParametros(id ? { ver: id } : {}, { replace: true });
  const vista = lista.data?.find((m) => m.id === ver);
  const de = (hoja: 'editar' | 'anotar' | 'parar') => (abierta && abierta.hoja === hoja ? abierta.maquina : null);
  const agregar = permisos.editar ? <Boton variante="primario" icono="mas" onClick={() => setAbierta({ hoja: 'nueva' })}>Agregar máquina</Boton> : undefined;

  if (lista.isPending) return <Cargando etiqueta="Cargando máquinas" />;
  if (lista.isError) return <EstadoVacio titulo="No pudimos cargar las máquinas" descripcion={lista.error.message} icono="aviso" />;
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo="Máquinas" accionPrincipal={agregar} />
      {lista.data.length === 0 ? (
        <EstadoVacio titulo="Todavía no anotaste tus máquinas" descripcion="Anota la guillotina, la plastificadora o el láser y cada cuánto les toca mantenimiento: el sistema te avisará en «Mi día»." icono="caja" />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.data.map((m) => (
            <TarjetaDeMaquina key={m.id} m={m} puedeEditar={permisos.editar} alAnotar={() => setAbierta({ hoja: 'anotar', maquina: m })} alParar={() => setAbierta({ hoja: 'parar', maquina: m })} alVer={() => verHistorial(m.id)} />
          ))}
        </ul>
      )}
      <HojaDeMaquina abierto={abierta?.hoja === 'nueva' || abierta?.hoja === 'editar'} maquina={de('editar')} hoy={hoy} alCerrar={cerrar} />
      <HojaDeMantenimiento maquina={de('anotar')} hoy={hoy} alCerrar={cerrar} />
      <HojaDeParada maquina={de('parar')} alCerrar={cerrar} />
      <HojaDeHistorial id={ver} titulo={vista?.nombre ?? 'Historial'} permisos={permisos} alCerrar={() => verHistorial(null)} alEditar={() => { if (vista) setAbierta({ hoja: 'editar', maquina: vista }); verHistorial(null); }} />
    </div>
  );
}
