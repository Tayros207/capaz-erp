import { useRef, useState, type ReactNode } from 'react';
import { MAXIMO_DE_TITULO_DE_APUNTE } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { CLASES_DE_CONTROL } from '../../shared/ui/campo-comun.ts';

type Props = {
  /** Para cuándo se anota, dicho en palabras («hoy», «el jueves 17», «sin fecha»): va en el texto de ayuda. */
  paraCuando: string;
  alCrear: (titulo: string) => Promise<boolean>;
  /** Un control extra a la izquierda (p. ej. elegir el día en la semana). */
  extra?: ReactNode;
};

/** Anotar con una línea y Enter: el apunte se crea en el día que se está viendo. */
export function AltaRapida({ paraCuando, alCrear, extra }: Props) {
  const [titulo, setTitulo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  async function enviar() {
    const t = titulo.trim();
    if (!t || enviando) return;
    setEnviando(true);
    const creado = await alCrear(t);
    setEnviando(false);
    if (creado) setTitulo('');
    campo.current?.focus();
  }

  return (
    <form className="flex flex-col gap-1" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      <div className="flex flex-wrap items-end gap-2">
        {extra}
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <label htmlFor="alta-rapida-de-apunte" className="text-sm font-medium text-texto">Anotar algo</label>
          <input
            id="alta-rapida-de-apunte" ref={campo} type="text" autoComplete="off" value={titulo} maxLength={MAXIMO_DE_TITULO_DE_APUNTE} enterKeyHint="done"
            placeholder="Escribe y pulsa Enter…" aria-describedby="alta-rapida-ayuda" onChange={(e) => setTitulo(e.target.value)} className={`${CLASES_DE_CONTROL} border-borde-fuerte`}
          />
        </div>
        <Boton type="submit" variante="primario" icono="mas" cargando={enviando} disabled={titulo.trim() === ''}>Anotar</Boton>
      </div>
      <p id="alta-rapida-ayuda" className="text-sm text-texto-suave">Se anota para {paraCuando}. Luego puedes agregarle detalle, pasos y responsable.</p>
    </form>
  );
}
