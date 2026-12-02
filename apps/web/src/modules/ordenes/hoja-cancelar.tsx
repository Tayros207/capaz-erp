import { useState } from 'react';
import { DESTINOS_DEL_ADELANTO, formatearSoles } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { CampoTextarea } from '../../shared/ui/campo-textarea.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';

export type DestinoDelPago = (typeof DESTINOS_DEL_ADELANTO)[number];

type Props = {
  abierto: boolean;
  /** Lo que el cliente ya pagó; 0 si no pagó nada o si la persona no ve Finanzas. */
  pagadoCentimos: number;
  /** Devuelve si se canceló: solo entonces se cierra la hoja. */
  alEnviar: (motivo: string, destino: DestinoDelPago | undefined) => Promise<boolean>;
  alCerrar: () => void;
};

const TEXTO_DE_DESTINO: Record<DestinoDelPago, string> = { devuelto: 'Se lo devolví', retenido: 'Me lo quedo' };

/** Qué va a pasar en Finanzas con cada respuesta, antes de aceptar. */
const LO_QUE_SIGUE: Record<DestinoDelPago, string> = {
  devuelto: 'En la bandeja te quedará propuesto anotar la salida de ese dinero y, si faltaba cobrar algo, cerrar la deuda.',
  retenido: 'No se mueve dinero. Si faltaba cobrar algo, en la bandeja te quedará propuesto cerrar la deuda.',
};

function Contenido({ pagadoCentimos, alEnviar, alCerrar }: Omit<Props, 'abierto'>) {
  const [motivo, setMotivo] = useState('');
  const [destino, setDestino] = useState<DestinoDelPago | ''>('');
  const [error, setError] = useState<string | undefined>();
  const [sinDestino, setSinDestino] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const pago = pagadoCentimos > 0;

  async function enviar() {
    setError(motivo.trim() ? undefined : 'Escribe el motivo antes de continuar.');
    setSinDestino(pago && !destino);
    if (!motivo.trim() || (pago && !destino)) return;
    setEnviando(true);
    const hecho = await alEnviar(motivo.trim(), pago && destino ? destino : undefined);
    setEnviando(false);
    if (hecho) alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void enviar(); }}>
      {pago ? (
        <>
          <CampoSelect etiqueta={`El cliente ya pagó ${formatearSoles(pagadoCentimos)}. ¿Qué pasó con ese dinero?`} value={destino} onChange={(e) => setDestino(e.target.value as DestinoDelPago | '')}>
            <option value="">Elige una respuesta</option>
            {DESTINOS_DEL_ADELANTO.map((d) => <option key={d} value={d}>{TEXTO_DE_DESTINO[d]}</option>)}
          </CampoSelect>
          {destino ? <p className="text-sm text-texto-suave">{LO_QUE_SIGUE[destino]}</p> : null}
          {sinDestino && !destino ? <p role="alert" className="text-sm font-medium text-peligro">Di si devolviste el dinero o si te lo quedas.</p> : null}
        </>
      ) : null}
      <CampoTextarea etiqueta="Motivo de la cancelación" filas={3} maxLength={300} value={motivo} error={error} onChange={(e) => setMotivo(e.target.value)} />
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton type="submit" variante="peligro" cargando={enviando}>Continuar</Boton>
      </div>
    </form>
  );
}

/** Hoja para cancelar un pedido: el motivo y, si el cliente ya pagó algo, qué se hizo con ese dinero. */
export function HojaCancelar({ abierto, ...resto }: Props) {
  return <HojaInferior abierto={abierto} alCerrar={resto.alCerrar} titulo="Cancelar pedido">{abierto ? <Contenido {...resto} /> : null}</HojaInferior>;
}
