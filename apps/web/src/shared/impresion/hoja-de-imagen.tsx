import { useEffect, useState } from 'react';
import { Boton } from '../ui/boton.tsx';
import { HojaInferior } from '../ui/hoja-inferior.tsx';
import { notificar } from '../ui/notificar.ts';
import { compartirImagen, copiarImagen, crearImagenDeLaHoja, descargarImagen, loQueSePuede } from './crear-imagen.ts';
import { accionesDeImagen, esImagenLarga, nombreDeImagen, type ClaveDeAccion } from './logica-imagen.ts';

type Lista = { fase: 'lista'; archivo: File; url: string; larga: boolean };
type Estado = { fase: 'creando' } | { fase: 'error' } | Lista;

function useImagenDeLaHoja(): Estado {
  const [estado, setEstado] = useState<Estado>({ fase: 'creando' });
  useEffect(() => {
    let vigente = true;
    let url: string | null = null;
    // La hoja en pantalla le pone a la página el nombre del documento (el mismo que toma el PDF).
    const nombre = nombreDeImagen(document.title);
    crearImagenDeLaHoja()
      .then(({ blob, altoPx }) => {
        if (!vigente) return;
        url = URL.createObjectURL(blob);
        setEstado({ fase: 'lista', archivo: new File([blob], nombre, { type: 'image/png' }), url, larga: esImagenLarga(altoPx) });
      })
      .catch(() => vigente && setEstado({ fase: 'error' }));
    return () => {
      vigente = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  return estado;
}

async function hacer(clave: ClaveDeAccion, { archivo, url }: Lista, alTerminar: () => void) {
  try {
    if (clave === 'compartir') {
      if (await compartirImagen(archivo)) alTerminar();
    } else if (clave === 'copiar') {
      await copiarImagen(archivo);
      notificar('Imagen copiada. Pégala en el chat con Ctrl+V.', 'exito');
    } else {
      descargarImagen(url, archivo.name);
      notificar('Imagen descargada.', 'exito');
    }
  } catch {
    notificar(clave === 'descargar' ? 'No se pudo descargar la imagen.' : 'No se pudo. Prueba con «Descargar» y adjunta la imagen.', 'error');
  }
}

function Acciones({ imagen, alCerrar }: { imagen: Lista; alCerrar: () => void }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
      {accionesDeImagen(loQueSePuede(imagen.archivo)).map((a, i) => (
        <Boton key={a.clave} variante={i === 0 ? 'primario' : undefined} tamano="grande" className="w-full sm:w-auto" onClick={() => void hacer(a.clave, imagen, alCerrar)}>
          {a.etiqueta}
        </Boton>
      ))}
    </div>
  );
}

/** El documento en pantalla convertido en imagen, para compartirlo, copiarlo o guardarlo. */
export function HojaDeImagen({ alCerrar }: { alCerrar: () => void }) {
  const estado = useImagenDeLaHoja();
  return (
    <HojaInferior abierto alCerrar={alCerrar} titulo="Documento como imagen" pie={estado.fase === 'lista' ? <Acciones imagen={estado} alCerrar={alCerrar} /> : undefined}>
      {estado.fase === 'creando' && <p role="status" className="py-6 text-center text-texto-suave">Creando la imagen…</p>}
      {estado.fase === 'error' && <p role="alert" className="py-6 text-center">No se pudo crear la imagen. Usa «Imprimir / Guardar como PDF».</p>}
      {estado.fase === 'lista' && (
        <div className="flex flex-col items-center gap-3">
          {estado.larga && <p role="note" className="text-sm text-texto-suave">Este documento pasa de una hoja y la imagen sale muy larga: para enviarlo conviene el PDF.</p>}
          <img src={estado.url} alt={`Imagen del documento: ${estado.archivo.name}`} className="max-h-[45dvh] max-w-full border border-borde bg-white" />
        </div>
      )}
    </HojaInferior>
  );
}
