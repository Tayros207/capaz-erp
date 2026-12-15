import type { Dispatch, SetStateAction } from 'react';
import { HojaMotivo } from '../hoja-motivo.tsx';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { anularPago, rechazarPagos } from './api.ts';
import { HojaArmarLote } from './hoja-armar-lote.tsx';
import { HojaDeOmitidos } from './hoja-de-omitidos.tsx';
import { HojaEditarPago } from './hoja-editar-pago.tsx';
import { contarResultado, type HojaAbierta } from './contar-resultado.ts';

type Props = { hoja: HojaAbierta; alCambiar: Dispatch<SetStateAction<HojaAbierta>>; alTerminarSeleccion: () => void };

/** Las hojas que abre la bandeja: editar, anular, rechazar, armar lote y el detalle de lo omitido. Solo una a la vez. */
export function HojasDelPanel({ hoja, alCambiar, alTerminarSeleccion }: Props) {
  // Cerrar una hoja no debe cerrar la que se abrió después (el rechazo abre la de omitidos antes de que la suya termine de cerrarse).
  const cerrar = (tipo: NonNullable<HojaAbierta>['tipo']) => () => alCambiar((h) => (h?.tipo === tipo ? null : h));
  const pago = hoja && 'pago' in hoja ? hoja.pago : null;
  const pagos = hoja && 'pagos' in hoja ? hoja.pagos : [];
  return (
    <>
      <HojaEditarPago abierto={hoja?.tipo === 'editar'} pago={hoja?.tipo === 'editar' ? pago : null} alCerrar={cerrar('editar')} />
      <HojaMotivo
        abierto={hoja?.tipo === 'anular'}
        titulo={pago ? `Anular ${pago.codigo}` : 'Anular pago'}
        textoEnviar="Anular pago"
        alEnviar={async (motivo) => (pago ? (await aplicarAccion(anularPago(pago.id, motivo))) !== null : false)}
        alCerrar={cerrar('anular')}
      />
      <HojaMotivo
        abierto={hoja?.tipo === 'rechazar'}
        titulo={pagos.length === 1 ? 'Rechazar el pago' : `Rechazar ${pagos.length} pagos`}
        etiqueta="Motivo del rechazo (lo verá quien programó el pago)"
        textoEnviar="Rechazar"
        alEnviar={async (motivo) => {
          const hecho = await aplicarAccion(rechazarPagos(pagos.map((p) => p.id), motivo));
          if (!hecho) return false;
          alTerminarSeleccion();
          alCambiar(contarResultado('rechazar', hecho.datos));
          return true;
        }}
        alCerrar={cerrar('rechazar')}
      />
      <HojaArmarLote abierto={hoja?.tipo === 'lote'} pagos={pagos} alCerrar={cerrar('lote')} alArmar={alTerminarSeleccion} />
      <HojaDeOmitidos abierto={hoja?.tipo === 'omitidos'} titulo="Pagos que no cambiaron" lineas={hoja?.tipo === 'omitidos' ? hoja.lineas : []} alCerrar={cerrar('omitidos')} />
    </>
  );
}
