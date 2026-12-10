import { useState } from 'react';
import { NOMBRES_DE_COMPROBANTE, type ComprobanteDto } from '@capaz/shared';
import { clienteDeConsultas } from '../../../../shared/api/cliente-de-consultas.ts';
import { llamar } from '../../../../shared/api/herramientas.ts';
import { Boton } from '../../../../shared/ui/boton.tsx';
import { Campo } from '../../../../shared/ui/campo.tsx';
import { CampoSelect } from '../../../../shared/ui/campo-select.tsx';
import { Dialogo } from '../../../../shared/ui/dialogo.tsx';
import { notificar } from '../../../../shared/ui/notificar.ts';
import { mensajeDeRechazo } from '../../logica.ts';
import { claveDeDeclaracion } from './claves.ts';

type Clase = 'error' | 'baja';

function Formulario({ c, mes, alCerrar }: { c: ComprobanteDto; mes: string; alCerrar: () => void }) {
  const [clase, setClase] = useState<Clase>('error');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [anulando, setAnulando] = useState(false);

  async function anular() {
    if (motivo.trim() === '') return setError('Cuéntanos el motivo.');
    setAnulando(true);
    const r = await llamar('comprobante_anular', { id: c.id, motivo: motivo.trim(), clase });
    setAnulando(false);
    if (r.ok && 'datos' in r) {
      notificar('Comprobante anulado.', 'exito');
      await clienteDeConsultas.invalidateQueries({ queryKey: claveDeDeclaracion(mes) });
      alCerrar();
    } else if ('error' in r) setError(mensajeDeRechazo(r.error.codigo, r.error.mensaje));
  }

  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void anular(); }}>
      <p className="text-sm">{NOMBRES_DE_COMPROBANTE[c.tipo]} {c.serie}-{c.numero} saldrá de los importes del mes. Queda guardado como anulado.</p>
      <CampoSelect etiqueta="¿Qué pasó?" value={clase} onChange={(e) => setClase(e.target.value as Clase)} ayuda={clase === 'error' ? 'Desaparece del registro: así no queda una fila repetida. Anota el correcto después.' : 'El comprobante existe pero se dio de baja: sigue en el registro con ceros, como pide SUNAT.'}>
        <option value="error">Lo anoté mal</option>
        <option value="baja">Se dio de baja</option>
      </CampoSelect>
      <Campo etiqueta="Motivo" value={motivo} error={error} maxLength={300} onChange={(e) => { setMotivo(e.target.value); setError(undefined); }} />
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="peligro" cargando={anulando}>Anular</Boton>
      </div>
    </form>
  );
}

/** Pregunta qué pasó y por qué antes de anular: «lo anoté mal» sale del registro, «se dio de baja» queda en cero. */
export function DialogoDeAnulacion({ comprobante, mes, alCerrar }: { comprobante: ComprobanteDto | null; mes: string; alCerrar: () => void }) {
  return (
    <Dialogo abierto={comprobante !== null} alCerrar={alCerrar} titulo="Anular el comprobante">
      {comprobante ? <Formulario c={comprobante} mes={mes} alCerrar={alCerrar} /> : null}
    </Dialogo>
  );
}
