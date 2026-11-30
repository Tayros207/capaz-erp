import { ArrowDownCircle, ArrowUpCircle, Mic } from 'lucide-react';
import { IconoMenu } from './iconos-menu.tsx';

const PROPIOS = { ingreso: ArrowDownCircle, egreso: ArrowUpCircle, dictar: Mic } as const;

export function IconoDeAccion({ nombre }: { nombre: string }) {
  const Glifo = PROPIOS[nombre as keyof typeof PROPIOS];
  return Glifo ? <Glifo aria-hidden className="size-5 shrink-0" strokeWidth={1.75} /> : <IconoMenu nombre={nombre} className="size-5" />;
}
