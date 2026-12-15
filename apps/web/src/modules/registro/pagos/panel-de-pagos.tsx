import { useState } from 'react';
import type { PagoDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { aprobarPagos } from './api.ts';
import { BarraDeSeleccion } from './barra-de-seleccion.tsx';
import { contarResultado, type HojaAbierta } from './contar-resultado.ts';
import { HojasDelPanel } from './hojas-del-panel.tsx';
import { ListaDePagos, type AccionSobreUnPago } from './lista-de-pagos.tsx';
import { ESTADO_DE_PESTANA, seleccionDePestana, totalDeElegidos, type FiltrosDePagos, type PermisosDePagos, type PestanaDePagos } from './logica-pagos.ts';

const VACIOS: Record<Exclude<PestanaDePagos, 'lotes'>, { titulo: string; descripcion: string }> = {
  por_aprobar: { titulo: 'No hay pagos por aprobar', descripcion: 'Los pagos que se programan desde Por pagar o con «Nuevo pago» aparecen aquí.' },
  aprobados: { titulo: 'No hay pagos aprobados', descripcion: 'Cuando se aprueben, podrás juntarlos en un lote para pagarlos en el banco.' },
  pagados: { titulo: 'Todavía no hay pagos pagados', descripcion: 'Los pagos que se marquen como pagados desde un lote quedan aquí.' },
};

type Props = { pestana: Exclude<PestanaDePagos, 'lotes'>; filtros: FiltrosDePagos; permisos: PermisosDePagos };

/** Una pestaña de pagos: su lista, la selección múltiple de esa pestaña (aprobar y rechazar, o armar lote) y las hojas que abre. */
export function PanelDePagos({ pestana, filtros, permisos }: Props) {
  const modo = seleccionDePestana(pestana, permisos);
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [visibles, setVisibles] = useState<PagoDto[]>([]);
  const [hoja, setHoja] = useState<HojaAbierta>(null);
  const [aprobando, setAprobando] = useState(false);
  // Lo elegido que ya no se ve (porque cambió un filtro) no se aprueba ni se rechaza a ciegas.
  const elegidos = visibles.filter((p) => seleccion.has(p.id));
  const quitarSeleccion = () => setSeleccion(new Set());

  async function aprobar() {
    setAprobando(true);
    const hecho = await aplicarAccion(aprobarPagos(elegidos.map((p) => p.id)));
    setAprobando(false);
    if (!hecho) return;
    quitarSeleccion();
    setHoja(contarResultado('aprobar', hecho.datos));
  }

  return (
    <div className="flex flex-col gap-3">
      <ListaDePagos
        estado={ESTADO_DE_PESTANA[pestana]}
        filtros={filtros}
        permisos={permisos}
        seleccion={modo ? seleccion : undefined}
        alSeleccionar={modo ? setSeleccion : undefined}
        alCargar={setVisibles}
        alAccionar={(tipo: AccionSobreUnPago, pago) => setHoja({ tipo, pago })}
        vacio={VACIOS[pestana]}
      />
      <BarraDeSeleccion cantidad={elegidos.length} totalCentimos={totalDeElegidos(elegidos, seleccion)} alLimpiar={quitarSeleccion}>
        {modo === 'aprobar' ? (
          <>
            <Boton variante="primario" cargando={aprobando} onClick={() => void aprobar()}>Aprobar</Boton>
            <Boton variante="peligro" onClick={() => setHoja({ tipo: 'rechazar', pagos: elegidos })}>Rechazar</Boton>
          </>
        ) : null}
        {modo === 'lote' ? <Boton variante="primario" onClick={() => setHoja({ tipo: 'lote', pagos: elegidos })}>Armar lote</Boton> : null}
      </BarraDeSeleccion>
      <HojasDelPanel hoja={hoja} alCambiar={setHoja} alTerminarSeleccion={quitarSeleccion} />
    </div>
  );
}
