import { Link } from 'react-router';

/** En vez de una cifra que saldría corta: qué ventas faltan anotar para poder darla. */
export function SinCifra({ falta, mes }: { falta: readonly string[]; mes: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-control border border-aviso/40 bg-aviso/10 p-3 text-sm">
      <p className="font-semibold text-texto">Todavía no se puede estimar: faltan ventas</p>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-texto">{falta.map((f) => <li key={f} className="break-words">{f}</li>)}</ul>
      <p className="text-texto-suave">Una cifra con ventas incompletas saldría más baja que la real. <Link to={`/comprobantes?ver=ventas&mes=${mes}`} className="font-medium text-accion underline">Anotar las ventas</Link></p>
    </div>
  );
}
