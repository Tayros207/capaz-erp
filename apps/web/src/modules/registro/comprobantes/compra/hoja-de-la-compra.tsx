import type { ComprobanteDto } from '@capaz/shared';
import { Boton } from '../../../../shared/ui/boton.tsx';
import { HojaInferior } from '../../../../shared/ui/hoja-inferior.tsx';
import { FichaDeLaCompra } from './ficha-de-la-compra.tsx';
import { nombreDeLaCompra } from './logica-de-la-compra.ts';

/** Lo que sigue al anotar una compra: su entrada al almacén y su pago. Se puede cerrar y completar después desde la lista. */
export function HojaDeLaCompra({ comprobante, alCerrar }: { comprobante: ComprobanteDto | null; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={comprobante !== null} alCerrar={alCerrar} titulo="Completa la compra">
      {comprobante ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-texto-suave">{nombreDeLaCompra(comprobante)} ya está anotada. Si quieres, sigue con esto ahora; también lo encuentras al abrirla en la lista.</p>
          <FichaDeLaCompra key={comprobante.id} comprobante={comprobante} />
          <div className="flex justify-end"><Boton onClick={alCerrar}>Listo</Boton></div>
        </div>
      ) : null}
    </HojaInferior>
  );
}
