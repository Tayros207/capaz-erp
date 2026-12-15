import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Boton } from '../../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Pestanas } from '../../../shared/ui/datos/pestanas.tsx';
import { useRetardo } from '../../../shared/ui/use-retardo.ts';
import { useAbrirPorEnlace } from '../../../shared/rutas/use-abrir-por-enlace.ts';
import { FiltrosDeLaBandeja } from './filtros-de-pagos.tsx';
import { HojaProgramarPago } from './hoja-programar-pago.tsx';
import { ListaDeLotes } from './lista-de-lotes.tsx';
import { esPestana, FILTROS_DE_PAGOS_VACIOS, PESTANAS_DE_PAGOS, type FiltrosDePagos, type PestanaDePagos } from './logica-pagos.ts';
import { PanelDePagos } from './panel-de-pagos.tsx';
import { useContadoresDeLaBandeja } from './use-contadores.ts';
import { usePermisosDePagos } from './use-pagos.ts';

/** Bandeja de pagos a proveedores: por aprobar, aprobados, lotes y pagados, con filtros y aprobación en grupo. */
export function PantallaBandeja() {
  const permisos = usePermisosDePagos();
  const [parametros, setParametros] = useSearchParams();
  const pedida = parametros.get('pestana');
  const activa: PestanaDePagos = esPestana(pedida) ? pedida : 'por_aprobar';
  const [filtros, setFiltros] = useState<FiltrosDePagos>(FILTROS_DE_PAGOS_VACIOS);
  const aplicados = useRetardo(filtros, 300);
  const [nuevo, setNuevo] = useState(false);
  const contadores = useContadoresDeLaBandeja();
  useAbrirPorEnlace(['pago'], permisos.programar, () => setNuevo(true));
  const irA = (id: string) => setParametros((p) => { p.set('pestana', id); return p; }, { replace: true });

  const pestanas = PESTANAS_DE_PAGOS.map((p) => ({
    id: p.id,
    etiqueta: contadores[p.id] ? `${p.texto} (${contadores[p.id]})` : p.texto,
    contenido: p.id === 'lotes' ? <ListaDeLotes puedeArmar={permisos.ejecutar} alIrAAprobados={() => irA('aprobados')} /> : <PanelDePagos key={p.id} pestana={p.id} filtros={aplicados} permisos={permisos} />,
  }));
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina
        titulo="Pagos a proveedores"
        accionPrincipal={permisos.programar ? <Boton variante="primario" icono="mas" onClick={() => setNuevo(true)}>Nuevo pago</Boton> : undefined}
      />
      {activa === 'lotes' ? null : <FiltrosDeLaBandeja valor={filtros} alCambiar={setFiltros} />}
      <Pestanas etiqueta="Estados de los pagos" pestanas={pestanas} activa={activa} onCambio={irA} />
      <HojaProgramarPago abierto={nuevo} deuda={null} alCerrar={() => setNuevo(false)} />
    </div>
  );
}
