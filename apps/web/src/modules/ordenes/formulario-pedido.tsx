import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { SelectorDeCliente } from '../../core/clientes/selector-de-cliente.tsx';
import { datosOError } from '../../shared/api/consultas.ts';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { CampoTextarea } from '../../shared/ui/campo-textarea.tsx';
import { SeccionDeHoja } from '../../shared/ui/seccion-de-hoja.tsx';
import { unir } from '../../shared/ui/unir.ts';
import { listarMiembros } from './api.ts';
import { FilasDePedido } from './filas-de-pedido.tsx';
import { igvDeLaHoja, sumarDias, type ErroresDePedido, type FormularioDePedido } from './logica.ts';

type Props = {
  valor: FormularioDePedido;
  errores: ErroresDePedido;
  /** Día del pedido: la entrega no puede ser anterior. */
  fecha: string;
  alCambiar: (cambio: Partial<FormularioDePedido>) => void;
};

const PLAZOS = [{ texto: 'El mismo día', dias: 0 }, { texto: 'Al día siguiente', dias: 1 }, { texto: 'En 3 días', dias: 3 }, { texto: 'En una semana', dias: 7 }] as const;

/** Fecha de entrega con atajos: casi siempre es «mañana» o «en una semana», sin abrir el calendario. */
function Entrega({ valor, errores, fecha, alCambiar }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <div className="max-w-xs">
        <Campo etiqueta="Fecha de entrega" type="date" min={fecha} value={valor.entregaEl} error={errores.entregaEl} ayuda="Opcional." onChange={(e) => alCambiar({ entregaEl: e.target.value })} />
      </div>
      <div role="group" aria-label="Plazos frecuentes" className="flex flex-wrap gap-2">
        {PLAZOS.map((p) => {
          const dia = sumarDias(fecha, p.dias);
          const elegido = valor.entregaEl === dia;
          return (
            <button key={p.dias} type="button" aria-pressed={elegido} onClick={() => alCambiar({ entregaEl: elegido ? '' : dia })}
              className={unir('min-h-(--alto-control) cursor-pointer rounded-full border px-3.5 text-sm font-medium', elegido ? 'border-accion bg-accion text-accion-texto' : 'border-borde bg-superficie text-texto hover:border-borde-fuerte')}>
              {p.texto}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Lo que casi nunca se toca va plegado, para que la hoja pida solo lo necesario. Se abre solo si ya tiene algo. */
function MasDetalles({ valor, errores, alCambiar }: Props) {
  // La lista de miembros exige su propio permiso: quien no lo tiene simplemente no ve el campo.
  const miembros = useQuery({ queryKey: ['miembros', 'para-responsable'], queryFn: async () => datosOError(await listarMiembros()).miembros, retry: false });
  const conAlgo = valor.notas !== '' || valor.responsableId !== '' || errores.notas !== undefined;
  return (
    <details open={conAlgo || undefined} className="group rounded-tarjeta border border-borde bg-superficie px-4 py-2">
      <summary className="flex min-h-(--alto-control) cursor-pointer items-center justify-between gap-2 font-medium text-texto select-none">
        Más detalles (opcional): notas y responsable
        <ChevronDown aria-hidden className="size-4 shrink-0 text-texto-suave transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 pt-2 pb-2 sm:grid-cols-2">
        {miembros.data ? (
          <CampoSelect etiqueta="Responsable" value={valor.responsableId} onChange={(e) => alCambiar({ responsableId: e.target.value })}>
            <option value="">Sin responsable</option>
            {miembros.data.map((m) => (
              <option key={m.personaId} value={m.personaId}>{m.nombre}</option>
            ))}
          </CampoSelect>
        ) : null}
        <div className="sm:col-span-2">
          <CampoTextarea etiqueta="Notas" filas={3} maxLength={4000} value={valor.notas} error={errores.notas} onChange={(e) => alCambiar({ notas: e.target.value })} />
        </div>
      </div>
    </details>
  );
}

function Igv({ valor, alCambiar }: Pick<Props, 'valor' | 'alCambiar'>) {
  return (
    <label className="flex w-fit min-h-(--alto-control) cursor-pointer items-center gap-2">
      <input type="checkbox" checked={valor.conIgv} onChange={(e) => alCambiar({ conIgv: e.target.checked })} className="size-5 cursor-pointer accent-accion" />
      <span className="flex flex-col">
        <span className="font-medium text-texto">Con IGV (se factura)</span>
        <span className="text-sm text-texto-suave">Actívalo solo si vas a emitir factura: los precios ya incluyen el IGV de 18 %. Apagado, el IGV no se muestra.</span>
      </span>
    </label>
  );
}

/** Los datos editables de un pedido en borrador, como tres preguntas en orden; lo opcional, plegado al final. */
export function FormularioPedido(props: Props) {
  const { valor, errores, alCambiar } = props;
  return (
    <div className="flex flex-col gap-8">
      <SeccionDeHoja numero={1} titulo="¿Quién te lo pide?">
        {/* Si el cliente no existe se crea aquí mismo y queda elegido. */}
        <div className="max-w-xl">
          <SelectorDeCliente valor={valor.cliente} alCambiar={(o) => alCambiar({ cliente: o ? { id: o.id, nombre: o.nombre } : null })} error={errores.cliente} />
        </div>
      </SeccionDeHoja>
      <SeccionDeHoja numero={2} titulo="¿Qué te pide?">
        <FilasDePedido sinTitulo lineas={valor.lineas} igvPorcentaje={igvDeLaHoja(valor)} clienteId={valor.cliente?.id} errores={errores.porLinea} error={errores.lineas} alCambiar={(lineas) => alCambiar({ lineas })} />
        <Igv valor={valor} alCambiar={alCambiar} />
      </SeccionDeHoja>
      <SeccionDeHoja numero={3} titulo="¿Para cuándo?">
        <Entrega {...props} />
      </SeccionDeHoja>
      <MasDetalles {...props} />
    </div>
  );
}
