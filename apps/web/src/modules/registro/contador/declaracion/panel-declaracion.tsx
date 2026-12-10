import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { centimosSchema, formatearSoles, NOMBRES_DE_COMPROBANTE, NOMBRES_DE_REGIMEN, REGIMENES, TASAS_DE_PAGO_A_CUENTA, type ComprobanteDto, type Regimen, type Yo } from '@capaz/shared';
import { clienteDeConsultas } from '../../../../shared/api/cliente-de-consultas.ts';
import { Boton } from '../../../../shared/ui/boton.tsx';
import { CampoMonto } from '../../../../shared/ui/campo-monto.tsx';
import { CampoPorcentaje } from '../../../../shared/ui/campo-porcentaje.tsx';
import { CampoSelect } from '../../../../shared/ui/campo-select.tsx';
import { Cifra, GrupoDeCifras } from '../../../../shared/ui/cifra.tsx';
import { Esqueleto } from '../../../../shared/ui/esqueleto.tsx';
import { Insignia } from '../../../../shared/ui/insignia.tsx';
import { cargarExtras, type Datos } from '../cargar.ts';
import { rangoDelMes } from '../logica.ts';
import { declaracionDelMes } from '../hojas.ts';
import type { Extras } from '../extras.ts';
import type { AlertaFiscal } from './alertas.ts';
import { claveDeDeclaracion } from './claves.ts';
import { errorDeTasaDeRenta, formularioDePedido, formularioVacio, type FormularioDeComprobante } from './formulario-comprobante.ts';
import { DialogoDeAnulacion } from './dialogo-anular.tsx';
import { ComoSalioElCalculo, Glosario, PasosDeLaDeclaracion } from './ayudas-del-panel.tsx';
import { cuentasDelMes } from './explicacion.ts';
import { HojaDeComprobante } from './hoja-comprobante.tsx';
import { TablaDeCompras } from './tabla-de-compras.tsx';
import type { OpcionesDeDeclaracion } from './hojas-de-declaracion.ts';

// «Declaración del mes»: el borrador de lo que se declara a SUNAT, con lo que conviene revisar y dónde anotar cada comprobante.

const hoyLocal = () => new Date().toLocaleDateString('en-CA');
/** El día con que se abre el formulario: hoy si el mes abierto es el actual; si es uno pasado, su último día. */
const diaDeAnotar = (mes: string) => (hoyLocal().startsWith(mes) ? hoyLocal() : rangoDelMes(mes).hasta);
const MAXIMO_DE_FILAS = 12;

function Alertas({ alertas, hayDatos }: { alertas: readonly AlertaFiscal[]; hayDatos: boolean }) {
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

function Ventas({ extras, mes, alAnotar }: { extras: Extras; mes: string; alAnotar: (f: FormularioDeComprobante) => void }) {
  const delPedido = new Map<string, ComprobanteDto[]>();
  for (const c of extras.comprobantes ?? []) if (c.estado === 'vigente' && c.origenTipo === 'pedido' && c.origenId) delPedido.set(c.origenId, [...(delPedido.get(c.origenId) ?? []), c]);
  const pedidos = extras.pedidos ?? [];
  const sin = pedidos.filter((p) => !delPedido.has(p.id));
  if (extras.pedidos === null) return null;
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-texto">Ventas del mes: {pedidos.length - sin.length} de {pedidos.length} con comprobante</h3>
      {sin.length === 0 ? <p className="text-sm text-texto-suave">Todos los pedidos del mes tienen su comprobante anotado.</p> : (
        <ul className="flex list-none flex-col divide-y divide-borde p-0">
          {sin.slice(0, MAXIMO_DE_FILAS).map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
              <span className="min-w-0 break-words">{p.codigo} · {p.clienteNombre} · <span className="whitespace-nowrap tabular-nums">{formatearSoles(p.totalCentimos)}</span></span>
              <Boton onClick={() => alAnotar(formularioDePedido(p, extras.documentos?.get(p.clienteId), diaDeAnotar(mes)))}>Anotar comprobante</Boton>
            </li>
          ))}
        </ul>
      )}
      {sin.length > MAXIMO_DE_FILAS ? <p className="text-sm text-texto-suave">y {sin.length - MAXIMO_DE_FILAS} pedidos más sin comprobante.</p> : null}
    </div>
  );
}

function Anotados({ lista, mes, alAnular }: { lista: readonly ComprobanteDto[]; mes: string; alAnular: (c: ComprobanteDto) => void }) {
  const delMes = lista.filter((c) => c.estado === 'vigente' && c.fechaEmision.startsWith(mes)).slice(-MAXIMO_DE_FILAS).reverse();
  if (delMes.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-texto">Últimos comprobantes anotados</h3>
      <ul className="flex list-none flex-col divide-y divide-borde p-0">
        {delMes.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
            <span className="min-w-0 break-words"><Insignia tono={c.sentido === 'venta' ? 'exito' : 'info'}>{c.sentido === 'venta' ? 'Venta' : 'Compra'}</Insignia> {NOMBRES_DE_COMPROBANTE[c.tipo]} {c.serie}-{c.numero}{c.contactoNombre ? ` · ${c.contactoNombre}` : ''} · <span className="whitespace-nowrap tabular-nums">{formatearSoles(c.totalCentimos)}</span></span>
            <Boton variante="fantasma" onClick={() => alAnular(c)}>Anular</Boton>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Opciones({ opciones, alCambiar }: { opciones: OpcionesDeDeclaracion; alCambiar: (o: OpcionesDeDeclaracion) => void }) {
  const delRegimen = TASAS_DE_PAGO_A_CUENTA[opciones.regimen];
  const cambiarRegimen = (regimen: Regimen) => {
    alCambiar({ ...opciones, regimen, tasaDeRentaMilesimas: null });
  };
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <CampoSelect etiqueta="Régimen de la empresa" value={opciones.regimen} onChange={(e) => cambiarRegimen(e.target.value as Regimen)}>
        {REGIMENES.map((r) => <option key={r} value={r}>{NOMBRES_DE_REGIMEN[r]}</option>)}
      </CampoSelect>
      {opciones.regimen === 'nrus' ? <span className="sm:col-span-2" /> : (
        <>
          <CampoPorcentaje etiqueta="Pago a cuenta de renta" valor={opciones.tasaDeRentaMilesimas ?? null} placeholder={delRegimen === null ? '' : String(delRegimen / 1000)} error={errorDeTasaDeRenta(opciones.tasaDeRentaMilesimas ?? null)} ayuda="Vacío usa el del régimen. Tu contador puede darte otro (coeficiente, 0.8 %, 0 %…) y el cálculo se actualiza al escribirlo." alCambiar={(v) => alCambiar({ ...opciones, tasaDeRentaMilesimas: v })} />
          <CampoMonto etiqueta="Saldo a favor de IGV del mes anterior" valor={opciones.saldoAFavorCentimos === 0 ? null : centimosSchema.parse(opciones.saldoAFavorCentimos)} ayuda="Lo que dice tu declaración anterior. Vacío si no tenías." alCambiar={(v) => alCambiar({ ...opciones, saldoAFavorCentimos: v ?? 0 })} />
        </>
      )}
    </div>
  );
}

type Props = { datos: Datos; mes: string; yo: Yo; opciones: OpcionesDeDeclaracion; alCambiarOpciones: (o: OpcionesDeDeclaracion) => void };

export function PanelDeDeclaracion({ datos, mes, yo, opciones, alCambiarOpciones }: Props) {
  const [hoja, setHoja] = useState<FormularioDeComprobante | null>(null);
  const [porAnular, setPorAnular] = useState<ComprobanteDto | null>(null);
  const q = useQuery({ queryKey: claveDeDeclaracion(mes), queryFn: () => cargarExtras(mes, datos, yo, true) });
  const extras = q.data;
  const borrador = extras ? declaracionDelMes({ mes, movimientos: datos.movimientos, extras, declaracion: opciones }) : null;
  const l = borrador?.liquidacion;
  const refrescar = () => clienteDeConsultas.invalidateQueries({ queryKey: claveDeDeclaracion(mes) });
  return (
    <section aria-labelledby="declaracion-del-mes" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h2 id="declaracion-del-mes" className="font-titulo font-semibold text-texto">Declaración del mes (borrador)</h2>
      <p className="text-sm text-texto-suave">Capaz arma tus registros de ventas y de compras, suma el IGV y estima el pago. No presenta nada a SUNAT: es un borrador para revisarlo con tu contador.</p>
      <PasosDeLaDeclaracion />
      <Opciones opciones={opciones} alCambiar={alCambiarOpciones} />
      {q.isPending ? <div aria-busy="true" aria-label="Preparando la declaración" className="flex flex-col gap-2"><Esqueleto className="h-20" /><Esqueleto className="h-20" /></div> : null}
      {q.isError ? <p role="alert" className="text-sm text-peligro">No pudimos preparar la declaración: {q.error.message}</p> : null}
      {extras && !extras.comprobantes ? <p role="alert" className="text-sm text-aviso">No se pudieron leer los comprobantes. {extras.avisos.join(' ')}</p> : null}
      {l && borrador ? (
        <>
          {l.regimen === 'nrus' ? null : (
            <GrupoDeCifras etiqueta="Lo que tocaría pagar">
              <Cifra etiqueta="IGV por pagar" valor={formatearSoles(l.igvPorPagarCentimos)} ayuda={l.saldoAFavorSiguienteCentimos > 0 ? `No pagas: quedan ${formatearSoles(l.saldoAFavorSiguienteCentimos)} a favor para el mes siguiente` : `Cobraste ${formatearSoles(l.igvDeVentasCentimos)} y descuentas ${formatearSoles(l.igvDeComprasCentimos)}`} />
              <Cifra etiqueta="Pago a cuenta de renta" valor={formatearSoles(l.pagoACuentaCentimos)} ayuda={`${(l.tasaDeRentaMilesimas ?? 0) / 1000} % de ${formatearSoles(l.ingresosNetosCentimos)} vendidos`} />
              <Cifra etiqueta="Total estimado" valor={formatearSoles(l.totalAPagarCentimos)} tono="aviso" />
            </GrupoDeCifras>
          )}
          <ComoSalioElCalculo cuentas={cuentasDelMes(l)} />
          <Alertas alertas={borrador.alertas} hayDatos={borrador.ventas.length + borrador.compras.length + (extras?.pedidos?.length ?? 0) > 0} />
          <Ventas extras={extras!} mes={mes} alAnotar={setHoja} />
          <TablaDeCompras key={mes} mes={mes} compras={borrador.compras} fechaInicial={diaDeAnotar(mes)} alAnotar={() => void refrescar()} />
          <Anotados lista={extras!.comprobantes ?? []} mes={mes} alAnular={setPorAnular} />
          <div className="flex flex-wrap gap-2">
            <Boton onClick={() => setHoja(formularioVacio('compra', diaDeAnotar(mes)))}>Anotar compra con más detalle</Boton>
            <Boton variante="fantasma" onClick={() => setHoja(formularioVacio('venta', diaDeAnotar(mes)))}>Anotar venta sin pedido</Boton>
          </div>
        </>
      ) : null}
      <Glosario />
      <DialogoDeAnulacion comprobante={porAnular} mes={mes} alCerrar={() => setPorAnular(null)} />
      <HojaDeComprobante inicial={hoja} alCerrar={() => setHoja(null)} alGuardar={() => { setHoja(null); void refrescar(); }} />
    </section>
  );
}
