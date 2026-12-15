import type { NumeroDeCuentaDto } from '@capaz/shared';
import { NOMBRES_DE_BANCO } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { numeroEnBloques, TEXTO_DE_TIPO_DE_NUMERO } from './logica-cuentas.ts';

/** El número completo de una cuenta, a la vista solo mientras la hoja está abierta. Quedó registrado quién lo pidió. */
export function HojaNumeroDeCuenta({ numero, alCerrar }: { numero: NumeroDeCuentaDto | null; alCerrar: () => void }) {
  async function copiar() {
    if (!numero) return;
    try {
      await navigator.clipboard.writeText(numero.numero);
      notificar('Número copiado.', 'exito');
    } catch {
      notificar('No se pudo copiar. Selecciona el número y cópialo a mano.', 'aviso');
    }
  }
  return (
    <HojaInferior abierto={numero !== null} alCerrar={alCerrar} titulo="Número completo de la cuenta">
      {numero ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-texto-suave">{NOMBRES_DE_BANCO[numero.banco]} · {TEXTO_DE_TIPO_DE_NUMERO[numero.tipoNumero]} · {numero.titular}</p>
          <p className="rounded-control border border-borde-fuerte bg-superficie-alta px-3 py-4 text-center font-mono text-2xl tracking-wider break-all select-all" aria-label="Número de cuenta">
            {numeroEnBloques(numero.numero, numero.tipoNumero)}
          </p>
          <p role="note" className="text-sm text-texto-suave">Quedó registrado que lo viste. Al cerrar esta hoja, el número desaparece de la pantalla.</p>
          <div className="flex justify-end gap-2">
            <Boton onClick={() => void copiar()}>Copiar número</Boton>
            <Boton variante="primario" onClick={alCerrar}>Cerrar</Boton>
          </div>
        </div>
      ) : null}
    </HojaInferior>
  );
}
