import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { centimosSchema, formatearSoles, SELLO_DE_ESTIMADO, type Yo } from '@capaz/shared';
import { CampoMonto } from '../../../../shared/ui/campo-monto.tsx';
import { Cifra, GrupoDeCifras } from '../../../../shared/ui/cifra.tsx';
import { Esqueleto } from '../../../../shared/ui/esqueleto.tsx';
import { Insignia } from '../../../../shared/ui/insignia.tsx';
import { cargarExtras, type Datos } from '../cargar.ts';
import { declaracionDelMes } from '../hojas.ts';
import { AlertasDelMes } from './alertas-del-mes.tsx';
import { claveDeDeclaracion } from './claves.ts';
import { SinCifra } from './sin-cifra.tsx';
import { ComoSalioElCalculo, Glosario, PasosDeLaDeclaracion } from './ayudas-del-panel.tsx';
import { cuentasDelMes } from './explicacion.ts';
import { describirPolitica } from '../../politica-fiscal/logica.ts';
import { usePoliticaFiscal } from '../../politica-fiscal/usar-politica.ts';
import type { OpcionesDeDeclaracion } from './hojas-de-declaracion.ts';

// «Declaración del mes»: el borrador de lo que se declara a SUNAT y lo que conviene revisar. Solo lee y calcula: los comprobantes se
// anotan en Comprobantes y cómo declara la empresa (régimen, tasas) se cambia en Ajustes › Comprobantes.

/** Cómo declara esta empresa, dicho en una línea. Se cambia en Ajustes; lo único que se escribe aquí es el saldo del mes anterior. */
function Opciones({ opciones, alCambiar }: { opciones: OpcionesDeDeclaracion; alCambiar: (o: OpcionesDeDeclaracion) => void }) {
  const { politica } = usePoliticaFiscal();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-texto-suave">{describirPolitica(politica)}. <Link to="/m/registro/ajustes" className="font-medium text-accion underline">Cambiar en Ajustes</Link></p>
      {opciones.regimen === 'nrus' ? null : (
        <div className="max-w-xs">
          <CampoMonto etiqueta="Saldo a favor de IGV del mes anterior" valor={opciones.saldoAFavorCentimos === 0 ? null : centimosSchema.parse(opciones.saldoAFavorCentimos)} ayuda="Lo que dice tu declaración anterior. Vacío si no tenías." alCambiar={(v) => alCambiar({ ...opciones, saldoAFavorCentimos: v ?? 0 })} />
        </div>
      )}
    </div>
  );
}

type Props = { datos: Datos; mes: string; yo: Yo; opciones: OpcionesDeDeclaracion; alCambiarOpciones: (o: OpcionesDeDeclaracion) => void };

export function PanelDeDeclaracion({ datos, mes, yo, opciones, alCambiarOpciones }: Props) {
  const q = useQuery({ queryKey: claveDeDeclaracion(mes), queryFn: () => cargarExtras(mes, datos, yo, true) });
  const extras = q.data;
  const borrador = extras ? declaracionDelMes({ mes, movimientos: datos.movimientos, extras, declaracion: opciones }) : null;
  const l = borrador?.liquidacion;
  return (
    <section aria-labelledby="declaracion-del-mes" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <div className="flex flex-wrap items-center gap-2"><h2 id="declaracion-del-mes" className="font-titulo font-semibold text-texto">Declaración del mes (borrador)</h2><Insignia tono="aviso">Estimado</Insignia></div>
      <p className="text-sm text-texto-suave">Capaz arma tus registros de ventas y de compras, suma el IGV y estima el pago. No presenta nada a SUNAT: es un borrador para revisarlo con tu contador.</p>
      <PasosDeLaDeclaracion />
      <Opciones opciones={opciones} alCambiar={alCambiarOpciones} />
      {q.isPending ? <div aria-busy="true" aria-label="Preparando la declaración" className="flex flex-col gap-2"><Esqueleto className="h-20" /><Esqueleto className="h-20" /></div> : null}
      {q.isError ? <p role="alert" className="text-sm text-peligro">No pudimos preparar la declaración: {q.error.message}</p> : null}
      {extras && !extras.comprobantes ? <p role="alert" className="text-sm text-aviso">No se pudieron leer los comprobantes. {extras.avisos.join(' ')}</p> : null}
      {l && borrador ? (
        <>
          {l.regimen === 'nrus' ? null : !borrador.completitud.completo ? <SinCifra falta={borrador.completitud.falta} mes={mes} /> : (
            <GrupoDeCifras etiqueta="Lo que tocaría pagar">
              <Cifra etiqueta="IGV por pagar" valor={formatearSoles(l.igvPorPagarCentimos)} ayuda={l.saldoAFavorSiguienteCentimos > 0 ? `No pagas: quedan ${formatearSoles(l.saldoAFavorSiguienteCentimos)} a favor para el mes siguiente` : `Cobraste ${formatearSoles(l.igvDeVentasCentimos)} y descuentas ${formatearSoles(l.igvDeComprasCentimos)}`} />
              <Cifra etiqueta="Pago a cuenta de renta" valor={formatearSoles(l.pagoACuentaCentimos)} ayuda={`${(l.tasaDeRentaMilesimas ?? 0) / 1000} % de ${formatearSoles(l.ingresosNetosCentimos)} vendidos`} />
              <Cifra etiqueta="Total estimado" valor={formatearSoles(l.totalAPagarCentimos)} tono="aviso" />
            </GrupoDeCifras>
          )}
          {borrador.completitud.completo ? <><ComoSalioElCalculo cuentas={cuentasDelMes(l)} /><p className="text-sm text-texto-suave">{SELLO_DE_ESTIMADO}</p></> : null}
          <AlertasDelMes alertas={borrador.alertas} hayDatos={borrador.ventas.length + borrador.compras.length + (extras?.pedidos?.length ?? 0) > 0} />
          <p className="text-sm text-texto-suave">¿Falta algo? Los comprobantes se anotan en <Link to="/comprobantes" className="font-medium text-accion underline">Comprobantes</Link>; esta pantalla solo los suma. Para ver el año contra los topes de tu régimen, abre <Link to={`/tributos?mes=${mes}`} className="font-medium text-accion underline">Tributos</Link>.</p>
        </>
      ) : null}
      <Glosario />
    </section>
  );
}
