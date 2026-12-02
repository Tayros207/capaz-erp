import { useState } from 'react';
import type { MaquinaDeTallerDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { resolverAccion } from '../acciones.ts';
import { pararMaquina } from './api.ts';

function Formulario({ maquina, alCerrar }: { maquina: MaquinaDeTallerDto; alCerrar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  async function guardar() {
    setGuardando(true);
    const bien = await resolverAccion(pararMaquina({ id: maquina.id, motivo: motivo.trim() || null }), 'Anotada como parada.');
    setGuardando(false);
    if (bien) alCerrar();
  }
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
      <Campo etiqueta="¿Qué le pasa? (opcional)" placeholder="Falla el rodillo, esperando repuesto…" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>Marcar como parada</Boton>
      </div>
    </form>
  );
}

export function HojaDeParada({ maquina, alCerrar }: { maquina: MaquinaDeTallerDto | null; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={maquina !== null} alCerrar={alCerrar} titulo={maquina ? `Se paró: ${maquina.nombre}` : 'Se paró'}>
      {maquina ? <Formulario maquina={maquina} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
