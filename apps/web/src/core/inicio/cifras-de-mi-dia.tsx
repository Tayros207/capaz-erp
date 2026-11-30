import type { LucideIcon } from 'lucide-react';
import { Banknote, CircleCheck, Clock3, Truck } from 'lucide-react';
import { Link } from 'react-router';
import { formatearSoles, type ResumenDeMiDia } from '@capaz/shared';
import { puedeAbrirse, menuDesdeYo } from '../../app/carcasa/menu.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { unir } from '../../shared/ui/unir.ts';

type Cifra = { rotulo: string; valor: string; pie: string; a: string; hay: boolean; tono: string; icono: LucideIcon };

const BASE = 'flex flex-col gap-1 rounded-tarjeta border border-borde bg-superficie p-3 shadow-tarjeta sm:p-4';

function cifras(r: ResumenDeMiDia): Cifra[] {
  return [
    { rotulo: 'Entregas atrasadas', valor: String(r.entregasAtrasadas), pie: 'Ver cuáles son', a: '/m/ordenes/entregas', hay: r.entregasAtrasadas > 0, tono: 'text-peligro', icono: Clock3 },
    { rotulo: 'Se entrega hoy', valor: String(r.entregasDeHoy), pie: 'Ver las entregas', a: '/m/ordenes/entregas', hay: r.entregasDeHoy > 0, tono: 'text-info', icono: Truck },
    { rotulo: 'Te deben (vencido)', valor: formatearSoles(r.porCobrarVencidoCentimos), pie: 'Ver quién debe', a: '/m/registro/por-cobrar', hay: r.porCobrarVencidoCentimos > 0, tono: 'text-aviso', icono: Banknote },
    { rotulo: 'Espera tu «sí»', valor: String(r.porAprobar), pie: 'Revisar y aprobar', a: '/bandeja', hay: r.porAprobar > 0, tono: 'text-accion', icono: CircleCheck },
  ];
}

/** Las cuatro cifras del día, en grande; cada una lleva a donde se resuelve (solo si la persona puede entrar). */
export function CifrasDeMiDia({ resumen }: { resumen: ResumenDeMiDia }) {
  const yo = useYo();
  const abiertos = yo ? menuDesdeYo(yo).familias.flatMap((f) => f.items).filter(puedeAbrirse).map((i) => i.ruta!) : [];
  const puedeIr = (a: string) => !a.startsWith('/m/') || abiertos.some((r) => a === r || a.startsWith(`${r}/`));
  return (
    <ul aria-label="Cifras de hoy" className="grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
      {cifras(resumen).filter((c) => puedeIr(c.a)).map((c) => {
        const cuerpo = (
          <>
            <span className="flex items-center gap-2 text-sm text-texto-suave">
              <c.icono aria-hidden className={unir('size-4 shrink-0', c.hay && c.tono)} />
              {c.rotulo}
            </span>
            <span className={unir('font-titulo text-2xl font-semibold tabular-nums sm:text-3xl', c.hay ? c.tono : 'text-texto-suave')}>{c.valor}</span>
            <span className="text-xs font-medium text-accion">{c.pie} →</span>
          </>
        );
        return (
          <li key={c.rotulo} className="flex">
            <Link to={c.a} className={unir(BASE, 'flex-1 transition duration-150 hover:-translate-y-0.5 hover:border-borde-fuerte hover:shadow-elevada')}>{cuerpo}</Link>
          </li>
        );
      })}
    </ul>
  );
}
