import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { BarraDeBusqueda } from '../../../shared/ui/datos/barra-de-busqueda.tsx';
import { SelectorDeRegistro } from '../../../shared/ui/selector-de-registro.tsx';
import { buscarContactos } from '../api.ts';
import { errorDeRangoDePagos, FILTROS_DE_PAGOS_VACIOS, hayFiltros, type FiltrosDePagos } from './logica-pagos.ts';

type Props = { valor: FiltrosDePagos; alCambiar: (f: FiltrosDePagos) => void };

/** Texto siempre a la vista; proveedor y fecha de vencimiento dentro de «Más filtros» para no llenar la pantalla del celular. */
export function FiltrosDeLaBandeja({ valor, alCambiar }: Props) {
  const cambiar = (c: Partial<FiltrosDePagos>) => alCambiar({ ...valor, ...c });
  const rango = errorDeRangoDePagos(valor);
  const conMasFiltros = valor.proveedor !== null || valor.desde !== '' || valor.hasta !== '';
  return (
    <div className="flex flex-col gap-3">
      <BarraDeBusqueda valor={valor.buscar} onCambio={(buscar) => cambiar({ buscar })} etiqueta="Buscar pagos" placeholder="Buscar por proveedor, concepto o código" maxLength={100} />
      <details className="rounded-tarjeta border border-borde bg-superficie" open={conMasFiltros}>
        <summary className="flex min-h-(--alto-control) cursor-pointer items-center px-3 text-sm font-medium text-texto">
          Más filtros{conMasFiltros ? ' (con filtros puestos)' : ''}
        </summary>
        <div className="flex flex-col gap-3 border-t border-borde p-3">
          <SelectorDeRegistro etiqueta="Proveedor" valor={valor.proveedor} alCambiar={(proveedor) => cambiar({ proveedor })} buscar={buscarContactos} textoSinResultados="Ningún proveedor se parece a eso" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Vence desde" type="date" value={valor.desde} onChange={(e) => cambiar({ desde: e.target.value })} />
            <Campo etiqueta="Vence hasta" type="date" value={valor.hasta} onChange={(e) => cambiar({ hasta: e.target.value })} error={rango} />
          </div>
          {hayFiltros(valor) ? <Boton className="self-start" onClick={() => alCambiar(FILTROS_DE_PAGOS_VACIOS)}>Quitar los filtros</Boton> : null}
        </div>
      </details>
    </div>
  );
}
