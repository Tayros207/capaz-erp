import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { listarEtapas } from './api.ts';
import { usePermisosDePedidos } from './acciones.ts';
import { CLAVE_ETAPAS } from './claves.ts';
import { GrupoDeEtapasDeEstado } from './grupo-de-etapas.tsx';
import { HojaEtapa, type AperturaDeEtapa } from './hoja-etapa.tsx';
import { agruparEtapas, hayLugarParaOtraEtapa } from './logica-etapas.ts';
import { Cargando } from './marco.tsx';

/** Lo que hay que saber antes de tocar las etapas, en palabras de todos los días. */
function Explicacion() {
  return (
    <div className="flex flex-col gap-2 rounded-tarjeta border border-borde bg-superficie-alta/60 p-4 text-sm text-texto">
      <p>Las etapas son los pasos de tu taller que se ven como columnas en el tablero de Producción. Las que ves aquí son un ejemplo para empezar: ajústalas a cómo trabaja tu empresa.</p>
      <p>Cada etapa pertenece a un estado del pedido (Confirmado, En proceso, Listo o Entregado) y <strong>ese estado no se puede cambiar después</strong>. Si te equivocas, crea otra etapa en el estado correcto y archiva la anterior: sus pedidos pasan a otra etapa del mismo estado.</p>
    </div>
  );
}

/** Ajustes de las etapas de producción (para quien tiene `ordenes:configurar`): crear, renombrar, ordenar y archivar. */
export function PantallaEtapas() {
  const { configurar } = usePermisosDePedidos();
  const [apertura, setApertura] = useState<AperturaDeEtapa | null>(null);
  const etapas = useQuery({ queryKey: CLAVE_ETAPAS, queryFn: async () => datosOError(await listarEtapas()).items, enabled: configurar });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <EncabezadoDePagina titulo="Ajustes de etapas" migas={[{ texto: 'Pedidos', a: '/m/ordenes' }, { texto: 'Producción', a: '/m/ordenes/tablero' }, { texto: 'Ajustes de etapas' }]} />
      {!configurar ? (
        <EstadoVacio titulo="No puedes ajustar las etapas" descripcion="Pídele a quien administra Pedidos que lo haga, o que te dé ese permiso." icono="caja" />
      ) : etapas.isPending ? (
        <Cargando etiqueta="Cargando las etapas" />
      ) : etapas.isError ? (
        <EstadoVacio titulo="No pudimos cargar las etapas" descripcion={etapas.error.message} icono="caja" accion={<Boton onClick={() => void etapas.refetch()}>Reintentar</Boton>} />
      ) : (
        <>
          <Explicacion />
          {agruparEtapas(etapas.data).map((g) => (
            <GrupoDeEtapasDeEstado key={g.estado} grupo={g} hayLugar={hayLugarParaOtraEtapa(etapas.data)} alCrear={() => setApertura({ grupo: g, etapa: null })} alRenombrar={(e) => setApertura({ grupo: g, etapa: { id: e.id, nombre: e.nombre } })} />
          ))}
          <HojaEtapa apertura={apertura} alCerrar={() => setApertura(null)} />
        </>
      )}
    </div>
  );
}
