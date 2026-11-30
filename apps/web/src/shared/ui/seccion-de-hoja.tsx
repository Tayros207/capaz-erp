import type { ReactNode } from 'react';

type Props = {
  numero?: number;
  titulo: string;
  /** Para llevar el foco aquí cuando algo falta. */
  campo?: string;
  children: ReactNode;
};

/** Un bloque de una hoja con su pregunta numerada («1 ¿Quién es el cliente?»): mismo encabezado y mismo espacio en todas. */
export function SeccionDeHoja({ numero, titulo, campo, children }: Props) {
  return (
    <section data-campo={campo} className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 font-titulo text-base font-semibold text-texto">
        {numero ? <NumeroDePaso numero={numero} /> : null}
        {titulo}
      </h3>
      {children}
    </section>
  );
}

/** El número en su círculo; es adorno visual: el orden ya lo da la página. */
export function NumeroDePaso({ numero }: { numero: number }) {
  return <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-accion text-sm font-semibold text-accion-texto">{numero}</span>;
}
