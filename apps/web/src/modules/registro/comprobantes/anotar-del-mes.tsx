import { useState, type ComponentProps } from 'react';
import { Boton } from '../../../shared/ui/boton.tsx';
import { totalesDelRegistro } from './filas.ts';
import { TablaDeComprobantes } from './tabla-de-comprobantes.tsx';

// Las dos formas de anotar, detrás de un botón para que lo registrado quede a la vista. La tabla rápida arranca abierta
// solo si el mes está vacío, y al cerrarla no se desmonta: lo que se estaba escribiendo no se pierde.

type Props = ComponentProps<typeof TablaDeComprobantes> & { alAbrirDetallada: () => void };

export function AnotarDelMes({ alAbrirDetallada, ...tabla }: Props) {
  const [abierta, setAbierta] = useState(() => totalesDelRegistro(tabla.registro).cantidad === 0);
  const unidades = tabla.sentido === 'compra' ? 'compras' : 'ventas';
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Boton variante={abierta ? 'secundario' : 'primario'} icono={abierta ? 'cerrar' : 'nueva'} aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
          {abierta ? 'Cerrar el formulario' : `Anotar ${unidades}`}
        </Boton>
        <Boton variante="fantasma" onClick={alAbrirDetallada}>Nota de crédito u otra moneda…</Boton>
      </div>
      <div hidden={!abierta}><TablaDeComprobantes {...tabla} /></div>
    </div>
  );
}
