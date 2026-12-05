import { Boton } from '../../shared/ui/boton.tsx';
import { lugaresDelFreno, textoDelFreno, type Freno } from './logica-freno.ts';
import { useServidoresMcp } from './servidores.ts';

export function LetreroDeFreno({ lugares, alNueva }: { lugares: string; alNueva: () => void }) {
  return (
    <div role="status" className="mb-2 flex flex-col gap-2 rounded-2xl border-2 border-aviso/50 bg-aviso/10 px-3.5 py-2.5 text-sm text-texto">
      <p className="[overflow-wrap:anywhere]">{textoDelFreno(lugares)}</p>
      <Boton className="self-start" onClick={alNueva}>Conversación nueva</Boton>
    </div>
  );
}

/** El aviso fijo junto a la caja del asistente mientras la conversación está frenada. */
export function AvisoDeFreno({ freno, alNueva }: { freno: NonNullable<Freno>; alNueva: () => void }) {
  const deServicios = freno.fuentes.some((f) => f.servidorId !== null);
  const servidores = useServidoresMcp(deServicios);
  const nombreDe = (id: string) => servidores.data?.find((s) => s.id === id)?.nombre ?? null;
  return <LetreroDeFreno lugares={lugaresDelFreno(freno.fuentes, nombreDe)} alNueva={alNueva} />;
}
