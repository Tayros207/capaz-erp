import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { MovimientoDeListadoDto, MovimientoDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { resolverAccion } from './acciones.ts';
import { anularMovimiento, listarMovimientos } from './api.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { CuentaYMedio, Monto } from './detalle-de-movimiento.tsx';
import { HojaParaAnularTodo } from './hoja-anular-todo.tsx';
import { HojaMotivo } from './hoja-motivo.tsx';
import { formatearDia } from './logica.ts';
import { esFilaDeTrabajo, tituloDeQuitar } from './logica-movimientos.ts';

// Mandar a la Papelera desde la lista: pide el motivo y anula el movimiento (el servidor confirma con lo que cambia).
// En una fila «Por trabajo» se elige: quitar un pago suelto o «Anular todo» (los pagos y la deuda de una vez).

type PropsDeElegir = { fila: MovimientoDeListadoDto; alElegir: (m: MovimientoDto) => void; alAnularTodo: () => void; alCerrar: () => void };

/** Los pagos vigentes de la deuda (todos, aunque la lista esté filtrada), cada uno con su botón. */
function ElegirPago({ fila, alElegir, alAnularTodo, alCerrar }: PropsDeElegir) {
  const deudaId = fila.deudaId ?? '';
  const pagos = useQuery({ queryKey: [...CLAVE_REGISTRO, 'pagos-de-deuda', deudaId], queryFn: async () => datosOError(await listarMovimientos({ deudaId, estado: 'activos', limite: 100 })) });
  return (
    <HojaInferior abierto alCerrar={alCerrar} titulo="¿Qué quieres mandar a la papelera?">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-texto-suave">
          «Quitar» saca solo ese pago: su monto vuelve a quedar pendiente en{' '}
          <Link to={`/m/registro/deudas/${deudaId}`} className="font-medium text-accion underline">la deuda {fila.deudaCodigo}</Link> y puedes restaurarlo desde la Papelera.
        </p>
        {pagos.isPending ? <Esqueleto className="h-24" /> : null}
        {pagos.isError ? <p role="alert" className="text-sm font-medium text-peligro">{pagos.error.message}</p> : null}
        <ul className="flex flex-col divide-y divide-borde rounded-control border border-borde empty:hidden">
          {(pagos.data?.items ?? []).map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2">
              <span className="flex flex-col">
                <span className="font-medium">{formatearDia(m.fecha)}</span>
                <span className="text-xs text-texto-suave">{m.codigo}</span>
              </span>
              <span className="text-sm"><CuentaYMedio m={m} /></span>
              <Monto m={m} />
              <Boton icono="borrar" aria-label={`Mover a la papelera ${m.codigo}`} onClick={() => alElegir(m)}>Quitar</Boton>
            </li>
          ))}
        </ul>
        {/* Solo quien ve la deuda puede anularla entera. */}
        {fila.grupo?.totalCentimos != null ? (
          <div className="flex flex-col gap-2 border-t border-borde pt-4">
            <Boton variante="peligro" icono="borrar" onClick={alAnularTodo}>Anular todo de una vez</Boton>
            <p className="text-sm text-texto-suave">Todos los pagos y la deuda juntos.</p>
          </div>
        ) : null}
      </div>
    </HojaInferior>
  );
}

function Contenido({ fila, alCerrar }: { fila: MovimientoDeListadoDto; alCerrar: () => void }) {
  const [elegido, setElegido] = useState<MovimientoDto | null>(esFilaDeTrabajo(fila) ? null : fila);
  const [todo, setTodo] = useState(false);
  if (todo) return <HojaParaAnularTodo deudaId={fila.deudaId} alCerrar={alCerrar} />;
  if (!elegido) return <ElegirPago fila={fila} alElegir={setElegido} alAnularTodo={() => setTodo(true)} alCerrar={alCerrar} />;
  return (
    <HojaMotivo
      abierto
      titulo={tituloDeQuitar(elegido)}
      textoEnviar="Continuar"
      alEnviar={async (motivo) => resolverAccion(await anularMovimiento(elegido.id, motivo), `${elegido.codigo} anulado: quedó en la Papelera.`)}
      alCerrar={alCerrar}
    />
  );
}

/** Se monta solo cuando hay una fila que quitar; cada fila empieza desde cero. */
export function HojaParaQuitar({ fila, alCerrar }: { fila: MovimientoDeListadoDto | null; alCerrar: () => void }) {
  return fila ? <Contenido key={fila.id} fila={fila} alCerrar={alCerrar} /> : null;
}
