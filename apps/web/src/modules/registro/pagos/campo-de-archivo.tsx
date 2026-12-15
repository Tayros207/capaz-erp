import { useId, useState } from 'react';
import type { ArchivoDeComprobante } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { ACEPTA_COMPROBANTE, tamanoLegible } from './logica-comprobante.ts';
import { prepararComprobante } from './leer-comprobante.ts';

type Props = { etiqueta: string; valor: ArchivoDeComprobante | null; alCambiar: (a: ArchivoDeComprobante | null) => void; ayuda?: string };

/** Elegir o fotografiar un comprobante: la foto se reduce a 150 KB en el navegador; un PDF entra si ya es chico. */
export function CampoDeArchivo({ etiqueta, valor, alCambiar, ayuda }: Props) {
  const id = useId();
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function elegir(archivo: File | undefined) {
    if (!archivo) return;
    setError(undefined);
    setLeyendo(true);
    try {
      alCambiar(await prepararComprobante(archivo));
    } catch (e) {
      alCambiar(null);
      setError(e instanceof Error ? e.message : 'No pudimos leer ese archivo.');
    } finally {
      setLeyendo(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-texto">{etiqueta}</label>
      <input
        id={id}
        type="file"
        accept={ACEPTA_COMPROBANTE}
        disabled={leyendo}
        aria-describedby={`${id}-nota`}
        onChange={(e) => { void elegir(e.target.files?.[0]); e.target.value = ''; }}
        className="min-h-(--alto-control) w-full rounded-control border border-borde-fuerte bg-superficie px-3 py-2 text-sm file:mr-3 file:cursor-pointer file:rounded-control file:border-0 file:bg-superficie-alta file:px-3 file:py-1.5 file:font-medium file:text-texto"
      />
      <p id={`${id}-nota`} className="text-sm text-texto-suave">{ayuda ?? 'Foto (se reduce sola) o PDF pequeño.'}</p>
      {leyendo ? <p role="status" className="text-sm text-texto-suave">Preparando el archivo…</p> : null}
      {error ? <p role="alert" className="text-sm font-medium text-peligro">{error}</p> : null}
      {valor ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-borde bg-superficie-alta px-3 py-2 text-sm">
          <span className="min-w-0 break-words">{valor.nombre} · {tamanoLegible(valor.dataUrl.length)}</span>
          <Boton variante="fantasma" onClick={() => alCambiar(null)}>Quitar</Boton>
        </div>
      ) : null}
    </div>
  );
}
