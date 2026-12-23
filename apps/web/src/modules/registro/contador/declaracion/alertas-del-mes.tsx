import { Insignia } from '../../../../shared/ui/insignia.tsx';
import type { AlertaFiscal } from './alertas.ts';

/** Lo que conviene revisar del mes: la misma lista en la declaración y en «Tributos». */
export function AlertasDelMes({ alertas, hayDatos }: { alertas: readonly AlertaFiscal[]; hayDatos: boolean }) {
  if (alertas.length === 0) return <p className="text-sm text-texto-suave">{hayDatos ? 'Nada que revisar: los comprobantes anotados cuadran.' : 'Todavía no hay comprobantes ni ventas este mes: no hay nada que revisar.'}</p>;
  return (
    <ul className="flex list-none flex-col divide-y divide-borde p-0">
      {alertas.map((a) => (
        <li key={a.texto} className="flex flex-col gap-1 py-2 text-sm">
          <span className="flex items-start gap-2"><Insignia tono={a.nivel === 'bloqueante' ? 'peligro' : 'aviso'}>{a.nivel === 'bloqueante' ? 'Revisar ya' : 'Aviso'}</Insignia><span className="min-w-0 break-words">{a.texto}</span></span>
          {a.detalle.length > 0 ? <ul className="ml-4 list-disc text-texto-suave">{a.detalle.map((d) => <li key={d} className="break-words">{d}</li>)}</ul> : null}
        </li>
      ))}
    </ul>
  );
}
