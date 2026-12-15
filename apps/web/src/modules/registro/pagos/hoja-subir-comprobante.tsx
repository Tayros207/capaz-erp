import { useState } from 'react';
import { TIPOS_DE_COMPROBANTE_DE_PAGO, type ArchivoDeComprobante, type PagoDto, type TipoDeComprobanteDePago } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { subirComprobante } from './api.ts';
import { CampoDeArchivo } from './campo-de-archivo.tsx';

const TEXTO_DE_TIPO: Record<TipoDeComprobanteDePago, string> = { factura: 'Factura del proveedor', comprobante: 'Comprobante de pago' };

function Contenido({ pago, alCerrar }: { pago: PagoDto; alCerrar: () => void }) {
  const [tipo, setTipo] = useState<TipoDeComprobanteDePago>('factura');
  const [numero, setNumero] = useState('');
  const [archivo, setArchivo] = useState<ArchivoDeComprobante | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);

  async function subir() {
    if (!numero.trim() && !archivo) return setError('Indica el número de operación, adjunta el archivo o ambos.');
    setError(undefined);
    setEnviando(true);
    const hecho = await aplicarAccion(subirComprobante({ pagoId: pago.id, tipo, ...(numero.trim() && { numeroDeOperacion: numero.trim() }), ...(archivo && { archivo }) }));
    setEnviando(false);
    if (!hecho) return;
    notificar('Comprobante agregado.', 'exito');
    alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void subir(); }}>
      <CampoSelect etiqueta="¿Qué es?" value={tipo} onChange={(e) => setTipo(e.target.value as TipoDeComprobanteDePago)}>
        {TIPOS_DE_COMPROBANTE_DE_PAGO.map((t) => <option key={t} value={t}>{TEXTO_DE_TIPO[t]}</option>)}
      </CampoSelect>
      <Campo etiqueta="Número (de operación o de la factura)" maxLength={60} value={numero} onChange={(e) => setNumero(e.target.value)} />
      <CampoDeArchivo etiqueta="Archivo" valor={archivo} alCambiar={setArchivo} />
      {error ? <p role="alert" className="text-sm font-medium text-peligro">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cerrar</Boton>
        <Boton type="submit" variante="primario" cargando={enviando}>Agregar</Boton>
      </div>
    </form>
  );
}

/** Agrega un comprobante (factura o prueba de pago) a un pago. */
export function HojaSubirComprobante({ abierto, pago, alCerrar }: { abierto: boolean; pago: PagoDto; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={abierto} alCerrar={alCerrar} titulo={`Agregar comprobante a ${pago.codigo}`}>
      {abierto ? <Contenido pago={pago} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
