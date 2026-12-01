import { ArrowUp, Mic } from 'lucide-react';
import { useRef, useState } from 'react';
import { pedirAlAsistente } from '../agente/pedido-directo.ts';
import { OrbeDelAsistente } from '../agente/orbe-del-asistente.tsx';

// Frases de ejemplo: enseñan qué se le puede decir. Se escriben en la caja, no se envían solas.
const EJEMPLOS = ['Me pagaron 200 soles de ', 'Gasté en tinta ', 'Pedido nuevo para ', '¿Quién me debe más?', '¿Qué entrego mañana?'];
const TINTAS = ['bg-tinta-c', 'bg-tinta-m', 'bg-tinta-y', 'bg-tinta-k'];
const REDONDO = 'grid size-12 shrink-0 cursor-pointer place-items-center rounded-full transition duration-150 active:scale-95';

/** La forma más corta de usar el ERP: contar lo que pasó, con las propias palabras. */
export function CuentaloAlAsistente() {
  const [texto, setTexto] = useState('');
  const caja = useRef<HTMLInputElement>(null);
  const enviar = () => {
    if (!texto.trim()) return caja.current?.focus();
    pedirAlAsistente(texto);
    setTexto('');
  };
  const probar = (frase: string) => {
    setTexto(frase);
    caja.current?.focus();
  };
  return (
    <section aria-labelledby="cuentalo" className="overflow-hidden rounded-3xl border border-borde bg-superficie shadow-elevada">
      {/* Tira de control, como la que se imprime al borde del pliego para revisar las tintas. */}
      <div aria-hidden="true" className="flex h-1.5">{TINTAS.map((t) => <span key={t} className={`flex-1 ${t}`} />)}</div>
      <div className="flex flex-col gap-3 p-4 sm:p-6">
        <div className="flex items-center gap-3">
          <OrbeDelAsistente tamano="size-10" />
          <div className="min-w-0">
            <h2 id="cuentalo" className="font-titulo text-xl font-semibold text-texto sm:text-2xl">¿Qué pasó hoy?</h2>
            <p className="text-sm text-texto-suave">Cuéntalo como se lo dirías a un ayudante: él lo anota o te lo busca.</p>
          </div>
        </div>
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
          <label htmlFor="cuentalo-caja" className="sr-only">Escribe lo que pasó o lo que quieres saber</label>
          <input id="cuentalo-caja" ref={caja} value={texto} maxLength={500} autoComplete="off" onChange={(e) => setTexto(e.target.value)}
            placeholder="Juan me pagó 200"
            className="h-12 min-w-0 flex-1 rounded-full border border-borde-fuerte bg-fondo px-5 text-base text-texto placeholder:text-texto-suave" />
          <button type="button" aria-label="Hablar con el asistente" title="Hablar" onClick={() => pedirAlAsistente()} className={`${REDONDO} border border-borde bg-superficie text-texto hover:border-borde-fuerte`}>
            <Mic aria-hidden className="size-5" />
          </button>
          <button type="submit" aria-label="Enviar al asistente" title="Enviar" className={`${REDONDO} bg-accion text-accion-texto hover:brightness-110`}>
            <ArrowUp aria-hidden className="size-5" />
          </button>
        </form>
        <div role="group" aria-label="Ejemplos" className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
          {EJEMPLOS.map((e) => (
            <button key={e} type="button" onClick={() => probar(e)} className="min-h-9 shrink-0 cursor-pointer rounded-full border border-dashed border-borde-fuerte px-3 text-sm text-texto-suave hover:border-accion hover:text-accion">
              {e.trim()}{e.endsWith(' ') ? '…' : ''}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
