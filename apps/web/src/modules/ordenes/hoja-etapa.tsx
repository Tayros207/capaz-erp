import { useState } from 'react';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { guardarNombreDeEtapa } from './acciones-etapas.ts';
import { MAXIMO_DE_NOMBRE_DE_ETAPA, validarNombreDeEtapa, type GrupoDeEtapas } from './logica-etapas.ts';

/** Qué se abre: una etapa nueva en un estado, o una existente para cambiarle el nombre. */
export type AperturaDeEtapa = { grupo: GrupoDeEtapas; etapa: { id: string; nombre: string } | null };

function Formulario({ apertura, alCerrar }: { apertura: AperturaDeEtapa; alCerrar: () => void }) {
  const { grupo, etapa } = apertura;
  const [nombre, setNombre] = useState(etapa?.nombre ?? '');
  const [error, setError] = useState<string | undefined>();
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    const problema = validarNombreDeEtapa(nombre, grupo, etapa?.id);
    setError(problema);
    if (problema) return;
    setGuardando(true);
    const r = await guardarNombreDeEtapa(nombre.trim(), etapa ? { id: etapa.id } : { estado: grupo.estado });
    setGuardando(false);
    if (r.ok) alCerrar();
    else setError(r.mensaje);
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <Campo etiqueta="Nombre de la etapa" value={nombre} maxLength={MAXIMO_DE_NOMBRE_DE_ETAPA} error={error} autoFocus placeholder="Ej.: Laminado" onChange={(e) => setNombre(e.target.value)} />
      <p className="text-sm text-texto-suave">
        {etapa ? `Esta etapa es de los pedidos «${grupo.titulo}» y no se puede pasar a otro estado.` : `Será una etapa de los pedidos «${grupo.titulo}», al final de la lista. El estado no se puede cambiar después: si te equivocas, crea otra y archiva esta.`}
      </p>
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>{etapa ? 'Guardar nombre' : 'Crear etapa'}</Boton>
      </div>
    </form>
  );
}

/** Hoja para crear una etapa o cambiarle el nombre. `apertura` nula = cerrada. */
export function HojaEtapa({ apertura, alCerrar }: { apertura: AperturaDeEtapa | null; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={apertura !== null} alCerrar={alCerrar} titulo={apertura?.etapa ? 'Renombrar etapa' : 'Nueva etapa'}>
      {apertura ? <Formulario key={apertura.etapa?.id ?? apertura.grupo.estado} apertura={apertura} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
