import type { ReactNode } from 'react';
import { formatearSoles, NOMBRES_DE_REGIMEN, type TributosEstimadosDto } from '@capaz/shared';
import { Cifra, GrupoDeCifras } from '../../../shared/ui/cifra.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { AlertasDelMes } from '../contador/declaracion/alertas-del-mes.tsx';
import { ComoSalioElCalculo } from '../contador/declaracion/ayudas-del-panel.tsx';
import { cuentasDelMes } from '../contador/declaracion/explicacion.ts';
import { SinCifra } from '../contador/declaracion/sin-cifra.tsx';
import { nombreDelMes } from '../logica-cobertura.ts';
import { textoDelVencimiento } from './logica-de-tributos.ts';

const TARJETA = 'flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta';

function LaCifra({ cifra: c }: { cifra: NonNullable<TributosEstimadosDto['cifra']> }) {
  return (
    <GrupoDeCifras etiqueta="Lo que va del mes" angosto>
      <Cifra etiqueta="Total estimado" valor={formatearSoles(c.totalAPagarCentimos)} tono="aviso" />
      <Cifra etiqueta="IGV" valor={formatearSoles(c.igvPorPagarCentimos)} ayuda={c.saldoAFavorSiguienteCentimos > 0 ? `Quedan ${formatearSoles(c.saldoAFavorSiguienteCentimos)} a favor` : `Cobraste ${formatearSoles(c.igvDeVentasCentimos)} y descuentas ${formatearSoles(c.igvDeComprasCentimos)}`} />
      <Cifra etiqueta="Renta" valor={formatearSoles(c.pagoACuentaCentimos)} ayuda={`${(c.tasaDeRentaMilesimas ?? 0) / 1000} % de ${formatearSoles(c.ingresosNetosCentimos)} vendidos`} />
    </GrupoDeCifras>
  );
}

/** Qué tan completo está el dato, siempre a la vista: la cifra vale lo que valga esto. */
function Completitud({ t }: { t: TributosEstimadosDto }) {
  const { completitud: c } = t;
  const pedidos = c.pedidosSinComprobante === null ? null : c.pedidosSinComprobante === 0 ? 'todos los pedidos tienen comprobante' : `${c.pedidosSinComprobante} ${c.pedidosSinComprobante === 1 ? 'pedido' : 'pedidos'} sin comprobante`;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
      <Insignia tono={c.completo ? 'exito' : 'aviso'}>{c.completo ? 'Ventas completas' : 'Faltan ventas'}</Insignia>
      <span className="min-w-0 break-words">{[`${c.ventasAnotadas} ${c.ventasAnotadas === 1 ? 'venta anotada' : 'ventas anotadas'}`, `${c.comprasAnotadas} ${c.comprasAnotadas === 1 ? 'compra anotada' : 'compras anotadas'}`, pedidos].filter(Boolean).join(' · ')}</span>
    </p>
  );
}

/** La estimación de un mes. Solo pinta lo que mandó el servidor: si vino sin cifra, dice qué falta. `saldo`: el campo del saldo a favor. */
export function FichaDelMes({ t, hoy, saldo }: { t: TributosEstimadosDto; hoy: string; saldo?: ReactNode }) {
  const plazo = textoDelVencimiento(t, hoy);
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <section aria-labelledby="tributos-del-mes" className={TARJETA}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="tributos-del-mes" className="font-titulo font-semibold text-texto first-letter:uppercase">{nombreDelMes(t.mes)} de {t.mes.slice(0, 4)}</h2>
          <Insignia tono="aviso">Estimado</Insignia>
          {t.enCurso ? <Insignia>En curso</Insignia> : null}
        </div>
        {t.cifra ? <LaCifra cifra={t.cifra} /> : null}
        {t.estado === 'incompleto' ? <SinCifra falta={t.completitud.falta} mes={t.mes} /> : null}
        {t.estado === 'no_calcula' ? <p className="text-sm text-texto">El Nuevo RUS paga una cuota fija al mes: aquí no se calcula.</p> : null}
        <Completitud t={t} />
        <div className="flex flex-col gap-0.5 border-t border-borde pt-3 text-sm">
          <p className="font-semibold text-texto">{plazo.titulo}</p>
          <p className="text-texto-suave">{plazo.detalle}</p>
        </div>
        <p className="text-sm text-texto-suave">{t.sello}</p>
      </section>
      <section aria-labelledby="tributos-revisar" className={TARJETA}>
        <h2 id="tributos-revisar" className="font-titulo font-semibold text-texto">Por revisar</h2>
        <p className="text-sm text-texto-suave">Régimen: {NOMBRES_DE_REGIMEN[t.regimen]}{t.regimenConfirmado ? '' : ' (por confirmar)'}</p>
        {t.avisos.length > 0 ? <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-texto">{t.avisos.map((a) => <li key={a} className="break-words">{a}</li>)}</ul> : null}
        <AlertasDelMes alertas={t.alertas} hayDatos={t.completitud.ventasAnotadas + t.completitud.comprasAnotadas > 0} />
        {saldo}
        {t.cifra ? <ComoSalioElCalculo cuentas={cuentasDelMes({ ...t.cifra, regimen: t.regimen })} /> : null}
      </section>
    </div>
  );
}
