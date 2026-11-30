import { ArrowRight, CircleCheck, CircleDot, CircleSlash, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { unir } from './unir.ts';

export type TonoDePaso = 'accion' | 'aviso' | 'peligro' | 'exito' | 'neutro';

const ESTILO: Record<TonoDePaso, { caja: string; icono: string; Icono: LucideIcon }> = {
  accion: { caja: 'border-accion/35 bg-accion/[0.07]', icono: 'bg-accion text-accion-texto', Icono: ArrowRight },
  aviso: { caja: 'border-aviso/40 bg-aviso/10', icono: 'bg-aviso text-texto-inverso', Icono: CircleDot },
  peligro: { caja: 'border-peligro/35 bg-peligro/[0.07]', icono: 'bg-peligro text-texto-inverso', Icono: TriangleAlert },
  exito: { caja: 'border-exito/35 bg-exito/10', icono: 'bg-exito text-texto-inverso', Icono: CircleCheck },
  neutro: { caja: 'border-borde bg-superficie-alta', icono: 'bg-borde-fuerte text-texto-inverso', Icono: CircleSlash },
};

type Props = {
  tono: TonoDePaso;
  /** Qué pasa, en pocas palabras («Falta cobrar S/ 390.00»). */
  titulo: string;
  /** Qué hacer ahora, dicho como se lo explicarías a alguien. */
  texto: string;
  /** Los botones: el primero es el que toca. */
  children?: ReactNode;
};

/** «¿Qué sigue?»: lo primero de una ficha. Dice en qué está y ofrece el botón que toca, para no tener que adivinar. */
export function SiguientePaso({ tono, titulo, texto, children }: Props) {
  const { caja, icono, Icono } = ESTILO[tono];
  return (
    <section aria-label="Qué sigue" className={unir('flex flex-col gap-3 rounded-tarjeta border-2 p-4 sm:flex-row sm:items-center', caja)}>
      <span className={unir('hidden size-11 shrink-0 place-items-center rounded-full sm:grid', icono)}>
        <Icono aria-hidden className="size-6" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-titulo text-lg font-semibold text-texto">{titulo}</p>
        <p className="text-sm text-texto-suave">{texto}</p>
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </section>
  );
}
