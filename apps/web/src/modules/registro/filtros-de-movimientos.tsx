import type { CuentaDto } from '@capaz/shared';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { errorDeRango, ETIQUETA_DE_ESTADO_DE_LISTADO, type FiltrosDeMovimientos } from './logica.ts';

type Props = {
  filtros: FiltrosDeMovimientos;
  alCambiar: (cambio: Partial<FiltrosDeMovimientos>) => void;
  cuentas: readonly CuentaDto[];
  /** El filtro «Estado» solo va en «Pago por pago»: «Por trabajo» junta lo vigente y la Papelera ya es lo anulado. */
  conEstado: boolean;
};

/** Filtros de Movimientos y de la Papelera: fechas, tipo, cuenta y (en «Pago por pago») el estado. */
export function CamposDeFiltro({ filtros, alCambiar, cuentas, conEstado }: Props) {
  return (
    <div className={`grid grid-cols-2 gap-3 ${conEstado ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
      <Campo etiqueta="Desde" type="date" value={filtros.desde} onChange={(e) => alCambiar({ desde: e.target.value })} />
      <Campo etiqueta="Hasta" type="date" value={filtros.hasta} onChange={(e) => alCambiar({ hasta: e.target.value })} error={errorDeRango(filtros)} />
      <CampoSelect etiqueta="Tipo" value={filtros.tipo} onChange={(e) => alCambiar({ tipo: e.target.value as FiltrosDeMovimientos['tipo'] })}>
        <option value="">Ingresos y egresos</option>
        <option value="ingreso">Solo ingresos</option>
        <option value="egreso">Solo egresos</option>
      </CampoSelect>
      <CampoSelect etiqueta="Cuenta" value={filtros.cuentaId} onChange={(e) => alCambiar({ cuentaId: e.target.value })}>
        <option value="">Todas las cuentas</option>
        {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </CampoSelect>
      {conEstado ? (
        <CampoSelect etiqueta="Estado" value={filtros.estado} onChange={(e) => alCambiar({ estado: e.target.value as FiltrosDeMovimientos['estado'] })}>
          {Object.entries(ETIQUETA_DE_ESTADO_DE_LISTADO).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </CampoSelect>
      ) : null}
    </div>
  );
}
