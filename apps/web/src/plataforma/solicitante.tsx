import { etiquetaDeRol } from '../core/ajustes/usuarios/logica.ts';
import type { SalidaDePlataforma } from './api.ts';
import { ChipDeModulo } from './chip-modulo.tsx';

type Persona = SalidaDePlataforma<'plataforma_solicitudes_listar'>['items'][number]['solicitante'];

function Fila({ titulo, codigos }: { titulo: string; codigos: string[] }) {
  if (codigos.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-texto-suave">{titulo}</span>
      {codigos.map((c) => (
        <ChipDeModulo key={c} codigo={c} compacto />
      ))}
    </div>
  );
}

/** Quién pide el módulo y de cuáles está a cargo (acceso completo). */
export function Solicitante({ persona }: { persona: Persona }) {
  if (!persona) return <p className="text-sm text-texto-suave">Quien la pidió ya no pertenece a la empresa.</p>;
  const entraATodo = persona.rol === 'owner' || persona.rol === 'admin';
  const de = (nivel: 'completo' | 'lectura') => persona.modulos.filter((m) => m.nivel === nivel).map((m) => m.modulo);
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="min-w-0 break-words text-texto">
        Solicita <span className="font-medium">{persona.nombre}</span>
        <span className="text-texto-suave"> · {etiquetaDeRol(persona.rol)} · {persona.correo}</span>
      </p>
      {entraATodo ? (
        <p className="text-texto-suave">A cargo de: todos los módulos de la empresa.</p>
      ) : persona.modulos.length === 0 ? (
        <p className="text-texto-suave">Sin módulos a cargo.</p>
      ) : (
        <>
          <Fila titulo="A cargo de:" codigos={de('completo')} />
          <Fila titulo="Solo consulta:" codigos={de('lectura')} />
        </>
      )}
    </div>
  );
}
