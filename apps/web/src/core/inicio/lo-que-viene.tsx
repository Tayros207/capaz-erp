import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatearSoles } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';
import { unir } from '../../shared/ui/unir.ts';
import { anchoDeBarra, repartir, type Tramo } from './lo-que-viene-logica.ts';

const TOPE = 100;
const hoyEnLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());

const abiertas = async (tipo: 'por_cobrar' | 'por_pagar') => datosOError(await llamar('deudas_listar', { tipo, estado: 'abiertas', limite: TOPE }));

function Barra({ valor, maximo, clase, rotulo }: { valor: number; maximo: number; clase: string; rotulo: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 min-w-0 flex-1 rounded-full bg-superficie-alta">
        <div className={unir('h-full rounded-full', clase)} style={{ width: `${anchoDeBarra(valor, maximo)}%` }} />
      </div>
      <span className={unir('w-28 shrink-0 text-right text-sm tabular-nums', valor > 0 ? 'font-semibold text-texto' : 'text-texto-suave')}>
        <span className="sr-only">{rotulo}: </span>{formatearSoles(valor)}
      </span>
    </div>
  );
}

function Filas({ tramos }: { tramos: Tramo[] }) {
  const maximo = Math.max(1, ...tramos.flatMap((t) => [t.entra, t.sale]));
  return (
    <ul className="flex list-none flex-col gap-3 p-0">
      {tramos.filter((t) => t.entra > 0 || t.sale > 0).map((t) => (
        <li key={t.clave} className="grid gap-1 sm:grid-cols-[11rem_1fr] sm:items-center sm:gap-3">
          <span className={unir('text-sm font-medium', t.clave === 'vencido' ? 'text-peligro' : 'text-texto')}>{t.titulo}</span>
          <div className="flex flex-col gap-1">
            <Barra valor={t.entra} maximo={maximo} clase="bg-exito" rotulo="Te deben" />
            <Barra valor={t.sale} maximo={maximo} clase="bg-aviso" rotulo="Debes" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Lo que te van a pagar y lo que tienes que pagar, de un vistazo. No aparece si no hay deudas abiertas. */
export function LoQueViene() {
  const [hoy] = useState(hoyEnLima);
  const q = useQuery({ queryKey: ['registro', 'lo-que-viene'], queryFn: async () => Promise.all([abiertas('por_cobrar'), abiertas('por_pagar')]), retry: false });
  if (!q.data) return null;
  const [cobrar, pagar] = q.data;
  if (cobrar.items.length + pagar.items.length === 0) return null;
  const recortado = cobrar.siguiente !== null || pagar.siguiente !== null;
  return (
    <section aria-labelledby="lo-que-viene" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="lo-que-viene" className="font-titulo text-lg font-semibold text-texto">Dinero que viene</h2>
        <p className="flex gap-4 text-sm text-texto-suave">
          <Link to="/m/registro/por-cobrar" className="inline-flex items-center gap-1.5 hover:text-accion"><span aria-hidden="true" className="size-2.5 rounded-full bg-exito" />Te deben</Link>
          <Link to="/m/registro/por-pagar" className="inline-flex items-center gap-1.5 hover:text-accion"><span aria-hidden="true" className="size-2.5 rounded-full bg-aviso" />Debes</Link>
        </p>
      </header>
      <Filas tramos={repartir(cobrar.items, pagar.items, hoy)} />
      {recortado ? <p className="text-xs text-texto-suave">Hay más de {TOPE} deudas abiertas: aquí se cuentan las primeras.</p> : null}
    </section>
  );
}
