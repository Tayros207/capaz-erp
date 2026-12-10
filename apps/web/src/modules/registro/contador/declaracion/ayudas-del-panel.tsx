import { GLOSARIO, type CuentaDelMes } from './explicacion.ts';

// Lo que explica la declaración con palabras simples: los tres pasos, cómo salió cada cifra y qué significa cada término.

const PASOS = [
  ['Anota', 'cada factura o boleta que emitiste o recibiste, con su serie y número.'],
  ['Revisa', 'los avisos: te dicen qué falta o qué no cuadra.'],
  ['Descarga', 'el Excel y mándaselo a tu contador.'],
] as const;

export function PasosDeLaDeclaracion() {
  return (
    <ol className="m-0 grid list-none gap-2 p-0 sm:grid-cols-3">
      {PASOS.map(([titulo, texto], i) => (
        <li key={titulo} className="flex items-start gap-2 text-sm">
          <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-superficie-alta text-xs font-semibold text-texto">{i + 1}</span>
          <span className="min-w-0"><strong className="font-semibold text-texto">{titulo}</strong> <span className="text-texto-suave">{texto}</span></span>
        </li>
      ))}
    </ol>
  );
}

/** «Cómo salió»: cada cuenta línea por línea, para que la cifra no sea una caja negra. */
export function ComoSalioElCalculo({ cuentas }: { cuentas: readonly CuentaDelMes[] }) {
  if (cuentas.length === 0) return null;
  return (
    <details className="rounded-control border border-borde p-3 text-sm">
      <summary className="cursor-pointer font-medium text-texto">¿Cómo salió este cálculo?</summary>
      <div className="mt-3 flex flex-col gap-4">
        {cuentas.map((c) => (
          <section key={c.titulo} aria-label={c.titulo} className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-texto">{c.titulo}</h3>
            <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
              {c.pasos.map((p) => (
                <li key={p.texto} className="flex flex-col gap-0.5 py-1.5">
                  <span className="flex justify-between gap-3">
                    <span className="min-w-0 break-words"><span aria-hidden className="mr-1.5 inline-block w-3 text-center text-texto-suave">{p.signo}</span>{p.texto}</span>
                    <span className={p.signo === '=' ? 'font-semibold whitespace-nowrap tabular-nums' : 'whitespace-nowrap tabular-nums'}>{p.valor}</span>
                  </span>
                  <span className="pl-[1.125rem] text-texto-suave">{p.nota}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}

export function Glosario() {
  return (
    <details className="rounded-control border border-borde p-3 text-sm">
      <summary className="cursor-pointer font-medium text-texto">¿Qué significa cada palabra?</summary>
      <dl className="m-0 mt-3 flex flex-col gap-2">
        {GLOSARIO.map((g) => (
          <div key={g.termino} className="flex flex-col gap-0.5">
            <dt className="font-semibold text-texto">{g.termino}</dt>
            <dd className="m-0 text-texto-suave">{g.significa}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
