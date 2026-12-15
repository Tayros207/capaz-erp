import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { BarraDeBusqueda } from '../../shared/ui/datos/barra-de-busqueda.tsx';
import { Boton } from '../../shared/ui/boton.tsx';
import { FILTROS_DE_FECHA, SIN_FILTROS, hayFiltros, opcionesDeResponsable, type FiltrosDeProduccion, type PersonaDeEquipo } from './logica-produccion.ts';

type Props = {
  filtros: FiltrosDeProduccion;
  alCambiar: (f: FiltrosDeProduccion) => void;
  equipo: readonly PersonaDeEquipo[];
  yoId: string | null;
};

/** Filtros del tablero: quién lo lleva, de qué cliente (o código) y para cuándo es la entrega. */
export function FiltrosDeProduccion({ filtros, alCambiar, equipo, yoId }: Props) {
  const cambiar = (c: Partial<FiltrosDeProduccion>) => alCambiar({ ...filtros, ...c });
  return (
    <section aria-label="Filtros del tablero" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoSelect etiqueta="Responsable" value={filtros.responsableId} onChange={(e) => cambiar({ responsableId: e.target.value })}>
          {opcionesDeResponsable(equipo, yoId).map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
        </CampoSelect>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-texto">Cliente o código</span>
          <BarraDeBusqueda etiqueta="Buscar por cliente o código de pedido" placeholder="Cliente o código…" valor={filtros.cliente} onCambio={(cliente) => cambiar({ cliente })} />
        </div>
      </div>
      <ChipsDeFiltro etiqueta="Fecha de entrega" valor={filtros.fecha} alCambiar={(fecha) => cambiar({ fecha })} opciones={FILTROS_DE_FECHA} />
      {hayFiltros(filtros) ? <div><Boton variante="fantasma" onClick={() => alCambiar(SIN_FILTROS)}>Quitar filtros</Boton></div> : null}
    </section>
  );
}
