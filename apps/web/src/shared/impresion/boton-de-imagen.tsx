import { lazy, Suspense, useState } from 'react';
import { Boton } from '../ui/boton.tsx';

// Lo que dibuja la imagen solo se descarga cuando alguien la pide.
const HojaDeImagen = lazy(() => import('./hoja-de-imagen.tsx').then((m) => ({ default: m.HojaDeImagen })));

type Props = { etiqueta?: string; className?: string };

/** Pide como imagen el documento que está en pantalla. */
export function BotonDeImagen({ etiqueta = 'Enviar / Guardar como imagen', className }: Props) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Boton tamano="grande" className={className} onClick={() => setAbierto(true)}>
        {etiqueta}
      </Boton>
      {abierto && (
        <Suspense fallback={null}>
          <HojaDeImagen alCerrar={() => setAbierto(false)} />
        </Suspense>
      )}
    </>
  );
}
