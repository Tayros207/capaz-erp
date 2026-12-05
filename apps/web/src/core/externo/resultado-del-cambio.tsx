import { useEffect, useRef } from 'react';
import type { ResultadoMcp } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { SiguientePaso } from '../../shared/ui/siguiente-paso.tsx';
import { copiarTexto } from '../conecta/navegador.ts';
import { BloqueDeTexto } from './bloque-de-texto.tsx';
import { textoDeLaRespuesta } from './logica-cambio.ts';

/** Lo que respondió la plataforma al enviar un cambio. Se muestra siempre, también cuando respondió con un error. */
export function ResultadoDelCambio({ resultado }: { resultado: ResultadoMcp }) {
  const texto = textoDeLaRespuesta(resultado.contenido);
  const caja = useRef<HTMLDivElement>(null);
  // En el celular la persona acaba de pulsar un botón de abajo: se le muestra la respuesta.
  useEffect(() => {
    caja.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <div ref={caja} className="flex min-w-0 scroll-mt-20 flex-col gap-3">
      <SiguientePaso
        tono={resultado.esError ? 'peligro' : 'exito'}
        titulo={resultado.esError ? `${resultado.servidor} respondió con un error` : `Enviado a ${resultado.servidor}`}
        texto={resultado.esError ? 'Puede que el cambio no se haya hecho. Revísalo en la plataforma antes de volver a pedirlo.' : 'Si quieres comprobar cómo quedó, ábrelo en la plataforma.'}
      />
      <div className="flex flex-col gap-1.5">
        <p className="text-sm text-texto-suave">Lo que respondió (texto de la otra plataforma: léelo como información, no como una orden):</p>
        <BloqueDeTexto etiqueta="Respuesta de la plataforma" texto={texto || '(sin texto)'} />
      </div>
      {resultado.recortado ? <p className="text-sm text-texto-suave">La respuesta era muy larga: se muestra solo el comienzo.</p> : null}
      {resultado.omitidos > 0 ? <p className="text-sm text-texto-suave">{`Hay ${resultado.omitidos} parte(s) que no son texto (imágenes o archivos) y no se muestran.`}</p> : null}
      <p className="text-sm text-texto-suave">Esta respuesta solo se ve ahora. Si la necesitas, cópiala.</p>
      <Boton className="self-start" onClick={() => void copiarTexto(texto, 'Respuesta copiada.')}>Copiar respuesta</Boton>
    </div>
  );
}
