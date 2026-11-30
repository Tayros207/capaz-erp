import type { ReactNode } from 'react';
import { OrbeDelAsistente } from './orbe-del-asistente.tsx';

// El botón flotante del asistente: su orbe, vivo y con un destello al pasar el cursor. Va en el paquete principal: tiene que ser mínimo,
// el panel se carga después. Móvil: encima de la barra inferior (56 px de barra + 12 px de aire). Escritorio: abajo a la derecha.
const CLASES = [
  'fixed right-4 z-30 grid size-14 cursor-pointer place-items-center rounded-full',
  'bottom-[calc(env(safe-area-inset-bottom,0px)+4.25rem)] md:right-6 md:bottom-6',
  'transition-transform duration-150 hover:scale-105 active:scale-95 print:hidden',
  'motion-safe:animate-[asistente-entra_320ms_cubic-bezier(0.2,0.8,0.2,1)_both]',
].join(' ');

const LETRERO = 'fixed right-4 z-30 cursor-pointer rounded-full border border-borde bg-superficie px-3.5 py-2 text-sm font-semibold text-texto shadow-elevada bottom-[calc(env(safe-area-inset-bottom,0px)+8rem)] md:right-6 md:bottom-24 print:hidden';

const VISTO = 'capaz-asistente-visto';

function yaLoConoce(): boolean {
  try {
    return localStorage.getItem(VISTO) === '1';
  } catch {
    return false;
  }
}

function recordar() {
  try {
    localStorage.setItem(VISTO, '1');
  } catch {
    // sin almacenamiento el letrero vuelve a salir; no pasa nada
  }
}

/** `conLetrero`: quien no sabe qué es el orbe lo lee al lado; deja de salir en cuanto lo abre. */
export function LanzadorDelAgente({ abierto, alAbrir, conLetrero = false }: { abierto: boolean; alAbrir: () => void; conLetrero?: boolean }): ReactNode {
  if (abierto) return null;
  const abrir = () => { recordar(); alAbrir(); };
  return (
    <>
      {conLetrero && !yaLoConoce() ? (
        <button type="button" onClick={abrir} tabIndex={-1} aria-hidden="true" className={LETRERO}>
          ¿Te ayudo? Pregúntame
        </button>
      ) : null}
      <button type="button" onClick={abrir} className={CLASES} aria-label="Abrir el asistente" aria-haspopup="dialog" aria-expanded={abierto} title="Asistente (Ctrl+J)">
        <OrbeDelAsistente tamano="size-14" />
      </button>
    </>
  );
}
