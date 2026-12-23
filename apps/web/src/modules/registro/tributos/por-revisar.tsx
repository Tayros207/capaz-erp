import { NOMBRES_DE_REGIMEN, type TributosEstimadosDto } from '@capaz/shared';
import { AlertasDelMes } from '../contador/declaracion/alertas-del-mes.tsx';
import { ComoSalioElCalculo } from '../contador/declaracion/ayudas-del-panel.tsx';
import { cuentasDelMes } from '../contador/declaracion/explicacion.ts';

/** Lo que conviene mirar antes de fiarse de la cifra, y la cuenta de «Con lo anotado» paso a paso. */
export function PorRevisar({ t }: { t: TributosEstimadosDto }) {
  return (
    <section aria-labelledby="tributos-revisar" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h2 id="tributos-revisar" className="font-titulo text-lg font-semibold text-texto">Por revisar</h2>
      <p className="text-sm text-texto-suave">Régimen: {NOMBRES_DE_REGIMEN[t.regimen]}{t.regimenConfirmado ? '' : ' (por confirmar)'}</p>
      {t.avisos.length > 0 ? <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-texto">{t.avisos.map((a) => <li key={a} className="break-words">{a}</li>)}</ul> : null}
      <AlertasDelMes alertas={t.alertas} hayDatos={t.completitud.ventasAnotadas + t.completitud.comprasAnotadas > 0} />
      {t.cifra ? <ComoSalioElCalculo cuentas={cuentasDelMes({ ...t.cifra, regimen: t.regimen })} /> : null}
    </section>
  );
}
