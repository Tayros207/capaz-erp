import { Boton } from '../../../shared/ui/boton.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';

type Props = { abierto: boolean; titulo: string; lineas: readonly string[]; alCerrar: () => void };

/** Los pagos que no cambiaron al aprobar o rechazar varios a la vez, cada uno con su razón. */
export function HojaDeOmitidos({ abierto, titulo, lineas, alCerrar }: Props) {
  return (
    <HojaInferior abierto={abierto} alCerrar={alCerrar} titulo={titulo}>
      {abierto ? (
        <div className="flex flex-col gap-4">
          <p className="text-texto-suave">Estos pagos no cambiaron. Corrige lo que dice cada uno y vuelve a intentarlo.</p>
          <ul className="flex list-disc flex-col gap-2 pl-5">
            {lineas.map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}
          </ul>
          <div className="flex justify-end">
            <Boton variante="primario" onClick={alCerrar}>Entendido</Boton>
          </div>
        </div>
      ) : null}
    </HojaInferior>
  );
}
