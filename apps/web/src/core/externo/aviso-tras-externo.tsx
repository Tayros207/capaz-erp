import { EXPLICACION_TRAS_EXTERNO } from './logica-cambio.ts';

/** Lo que distingue una propuesta hecha después de leer contenido de fuera. */
export function AvisoTrasExterno() {
  return (
    <div role="note" className="rounded-tarjeta border-2 border-aviso/40 bg-aviso/10 p-3 text-sm text-texto">
      <p className="font-semibold">Revisa con más cuidado</p>
      <p>{EXPLICACION_TRAS_EXTERNO}</p>
    </div>
  );
}
