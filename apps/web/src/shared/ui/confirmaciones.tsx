import { useSyncExternalStore } from 'react';
import { Boton } from './boton.tsx';
import { almacenDeConfirmacion, responderConfirmacion } from './confirmar.ts';
import { Dialogo } from './dialogo.tsx';

/** Diálogo de `confirmar()`: se monta una sola vez (en `Proveedores`). */
export function Confirmaciones() {
  const pedido = useSyncExternalStore(almacenDeConfirmacion.suscribir, almacenDeConfirmacion.leer, almacenDeConfirmacion.leer);
  const responder = (acepto: boolean) => pedido && responderConfirmacion(pedido, acepto);
  return (
    <Dialogo
      abierto={pedido !== null}
      alCerrar={() => responder(false)}
      titulo={pedido?.titulo ?? ''}
      ancho={pedido?.formato === 'tecnico'}
      acciones={
        <>
          <Boton onClick={() => responder(false)}>Cancelar</Boton>
          <Boton variante={pedido?.peligroso ? 'peligro' : 'primario'} onClick={() => responder(true)}>
            {pedido?.textoConfirmar}
          </Boton>
        </>
      }
    >
      {pedido?.formato === 'tecnico' ? (
        <pre tabIndex={0} aria-label="Lo que se va a confirmar" className="max-h-[50dvh] overflow-auto rounded-control border border-borde bg-superficie-alta p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{pedido.mensaje}</pre>
      ) : (
        <p className="max-h-[60dvh] overflow-y-auto whitespace-pre-line [overflow-wrap:anywhere]">{pedido?.mensaje}</p>
      )}
    </Dialogo>
  );
}
