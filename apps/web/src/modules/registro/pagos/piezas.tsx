import type { ReactNode } from 'react';
import type { EstadoDeCuentaDeProveedor, EstadoDeLoteDePago, EstadoDePagoAProveedor } from '@capaz/shared';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { TEXTO_DE_ESTADO_DE_CUENTA, TONO_DE_ESTADO_DE_CUENTA } from './logica-cuentas.ts';
import { TEXTO_DE_ESTADO_DE_LOTE, TONO_DE_ESTADO_DE_LOTE } from './logica-lotes.ts';
import { TEXTO_DE_ESTADO_DE_PAGO, TONO_DE_ESTADO_DE_PAGO, type PlazoDePago } from './logica-pagos.ts';
import { AVISO_DE_UN_SOLO_USUARIO } from './logica-ajustes.ts';

// Piezas pequeñas que repiten varias pantallas de pagos.

export const InsigniaDePago = ({ estado }: { estado: EstadoDePagoAProveedor }) => <Insignia tono={TONO_DE_ESTADO_DE_PAGO[estado]}>{TEXTO_DE_ESTADO_DE_PAGO[estado]}</Insignia>;
export const InsigniaDeLote = ({ estado }: { estado: EstadoDeLoteDePago }) => <Insignia tono={TONO_DE_ESTADO_DE_LOTE[estado]}>{TEXTO_DE_ESTADO_DE_LOTE[estado]}</Insignia>;
export const InsigniaDeCuenta = ({ estado }: { estado: EstadoDeCuentaDeProveedor }) => <Insignia tono={TONO_DE_ESTADO_DE_CUENTA[estado]}>{TEXTO_DE_ESTADO_DE_CUENTA[estado]}</Insignia>;

const COLOR_DE_PLAZO: Record<PlazoDePago['tono'], string> = { peligro: 'font-semibold text-peligro', aviso: 'font-medium text-aviso', neutro: 'text-texto-suave' };

/** El plazo con su color y, aparte del color, con palabras («Venció hace 3 días»): el color solo nunca dice el estado. */
export const TextoDePlazo = ({ plazo }: { plazo: PlazoDePago | null }) => (plazo ? <span className={`text-sm ${COLOR_DE_PLAZO[plazo.tono]}`}>{plazo.texto}</span> : null);

/** Un dato con su nombre encima, para las fichas. */
export function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-texto-suave">{nombre}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

/** El aviso fijo del modo de un solo usuario: se ve en todas las pantallas de pagos mientras esté activado. */
export function AvisoDeUnSoloUsuario() {
  return (
    <p role="status" className="rounded-control border border-aviso/40 bg-aviso/10 px-3 py-2 text-sm font-medium text-texto">
      {AVISO_DE_UN_SOLO_USUARIO}
    </p>
  );
}

/** Un mensaje de problema dentro de una hoja (varias líneas si el servidor nombró varios pagos). */
export function CajaDeProblema({ titulo, lineas }: { titulo: string; lineas: readonly string[] }) {
  return (
    <div role="alert" className="flex flex-col gap-1 rounded-control border border-peligro/40 bg-peligro/10 px-3 py-2 text-sm text-texto">
      <p className="font-semibold text-peligro">{titulo}</p>
      {lineas.length > 0 ? (
        <ul className="list-disc pl-5">
          {lineas.map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}
        </ul>
      ) : null}
    </div>
  );
}
