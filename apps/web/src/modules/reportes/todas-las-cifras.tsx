import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import type { PanelDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { cargarPanel, type Periodo } from './api.ts';
import { BloqueDeModulo } from './bloque-de-modulo.tsx';
import { CLAVE_REPORTES } from './claves.ts';

function Contenido({ panel, puedeExportar }: { panel: UseQueryResult<PanelDto, Error>; puedeExportar: boolean }) {
  if (panel.isPending) {
    return <div aria-busy="true" aria-label="Cargando indicadores" className="flex flex-col gap-2"><Esqueleto className="h-24" /><Esqueleto className="h-24" /></div>;
  }
  if (panel.isError) return <EstadoVacio titulo="No pudimos cargar los indicadores" descripcion={panel.error.message} icono="caja" accion={<Boton onClick={() => void panel.refetch()}>Reintentar</Boton>} />;
  if (panel.data.bloques.length === 0) return <EstadoVacio titulo="Sin indicadores" descripcion="Ninguno de tus módulos tiene un resumen disponible para ti." icono="caja" />;
  return (
    <>
      <p className="text-sm text-texto-suave">No se muestran las cifras en cero{puedeExportar ? '; el Excel las trae todas' : ''}.</p>
      {panel.data.bloques.map((b) => <BloqueDeModulo key={b.modulo} bloque={b} />)}
    </>
  );
}

type Props = { periodo: Periodo; /** Sin un resumen arriba, el detalle empieza abierto. */ abiertas: boolean; puedeExportar: boolean };

/** El detalle de todos los módulos: plegado cuando ya hay un resumen arriba, y solo se pide al abrirlo. */
export function TodasLasCifras({ periodo, abiertas, puedeExportar }: Props) {
  const [elegido, setElegido] = useState<boolean | null>(null);
  const abierto = elegido ?? abiertas;
  const panel = useQuery({
    queryKey: [...CLAVE_REPORTES, 'panel', periodo.desde, periodo.hasta],
    queryFn: async () => datosOError(await cargarPanel(periodo)),
    enabled: abierto,
  });
  return (
    <details open={abierto} onToggle={(e) => setElegido(e.currentTarget.open)}>
      <summary className="flex min-h-(--alto-control) cursor-pointer items-center rounded-tarjeta border border-borde px-4 font-medium">Ver todas las cifras</summary>
      {/* Sin relleno a los lados: en el celular los montos se partirían en dos líneas. */}
      <div className="flex flex-col gap-4 pt-4">
        {abierto ? <Contenido panel={panel} puedeExportar={puedeExportar} /> : null}
      </div>
    </details>
  );
}
