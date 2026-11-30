import { CircleHelp, X } from 'lucide-react';
import { useState } from 'react';
import { ayudaDe } from './ayuda-de-pantalla-logica.ts';

const CLAVE = 'capaz-ayudas-ocultas';

// Preferencia de cada navegador: si no hay almacenamiento (ventana privada), la ayuda simplemente se ve.
function leerOcultas(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function guardar(rutas: string[]) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(rutas));
  } catch {
    // sin almacenamiento no se recuerda
  }
}

/** Una línea que dice para qué sirve la pantalla. Quien ya la conoce la oculta y la recupera con «¿Para qué sirve?». */
export function AyudaDePantalla({ ruta }: { ruta: string }) {
  const [ocultas, setOcultas] = useState(leerOcultas);
  const texto = ayudaDe(ruta);
  if (!texto) return null;
  const cambiar = (nuevas: string[]) => { guardar(nuevas); setOcultas(nuevas); };

  if (ocultas.includes(ruta)) {
    return (
      <div className="mb-1 flex justify-end">
        <button type="button" onClick={() => cambiar(ocultas.filter((r) => r !== ruta))} className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-control px-2 text-xs font-medium text-texto-suave hover:text-accion">
          <CircleHelp aria-hidden className="size-3.5" />
          ¿Para qué sirve?
        </button>
      </div>
    );
  }
  return (
    <aside aria-label="Para qué sirve esta pantalla" className="mb-4 flex items-start gap-3 rounded-tarjeta border border-info/25 bg-info/10 py-2 pr-2 pl-3 text-sm text-texto">
      <CircleHelp aria-hidden className="mt-1.5 size-4 shrink-0 text-info" />
      <p className="min-w-0 flex-1 py-1">{texto}</p>
      <button type="button" aria-label="Ocultar esta ayuda" onClick={() => cambiar([...ocultas, ruta])} className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-control text-texto-suave hover:bg-superficie hover:text-texto">
        <X aria-hidden className="size-4" />
      </button>
    </aside>
  );
}
