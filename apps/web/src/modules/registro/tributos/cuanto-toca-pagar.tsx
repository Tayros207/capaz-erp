import { Link } from 'react-router';
import { formatearSoles, NOMBRES_DE_REGIMEN, SELLO_DE_PROYECCION, type EscenarioDto, type TributosAnalizadosDto } from '@capaz/shared';
import { Muestra } from '../../../shared/ui/grafico-apilado.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { SinCifra } from '../contador/declaracion/sin-cifra.tsx';
import { cuentaRegresiva, IGV, mesLargo, RENTA } from './logica-de-analisis.ts';
import { diaEnPalabras } from './logica-de-tributos.ts';

const BLOQUE = 'flex flex-col gap-2 rounded-control border border-borde bg-superficie p-3';

/** IGV y renta como partes de un mismo total. */
function Composicion({ cifra: c, hueca }: { cifra: NonNullable<EscenarioDto['cifra']>; hueca: boolean }) {
  const partes = [{ nombre: 'IGV', valor: c.igvPorPagarCentimos, color: IGV }, { nombre: 'Renta', valor: c.pagoACuentaCentimos, color: RENTA }];
  return (
    <div className="flex flex-col gap-2">
      {/* La barra repite lo que dice la lista: para un lector de pantalla sobra. */}
      {c.totalAPagarCentimos > 0 ? (
        <div aria-hidden className="flex h-2.5 gap-0.5">
          {partes.filter((p) => p.valor > 0).map((p) => <span key={p.nombre} className="h-full min-w-1 rounded-full" style={{ flexGrow: p.valor, flexBasis: 0, background: hueca ? `color-mix(in oklab, ${p.color} 45%, transparent)` : p.color }} />)}
        </div>
      ) : null}
      <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {partes.map((p) => (
          <div key={p.nombre} className="flex items-center gap-1.5">
            <Muestra color={p.color} hueca={hueca} />
            <dt className="text-texto-suave">{p.nombre}</dt>
            <dd className="m-0 font-semibold text-texto">{formatearSoles(p.valor)}</dd>
          </div>
        ))}
      </dl>
      {c.saldoAFavorSiguienteCentimos > 0 ? <p className="text-sm text-texto-suave">Quedan {formatearSoles(c.saldoAFavorSiguienteCentimos)} de IGV a favor para el mes siguiente.</p> : null}
    </div>
  );
}

function Vencimiento({ a }: { a: TributosAnalizadosDto }) {
  const { vencimiento, sinVencimiento } = a.estimacion;
  const cuenta = cuentaRegresiva(a.diasParaVencer);
  return (
    <div className={BLOQUE}>
      <h3 className="text-sm font-medium text-texto-suave">Fecha límite</h3>
      {vencimiento && cuenta ? (
        <>
          <p className="flex flex-wrap items-center gap-2"><span className="font-titulo text-2xl font-semibold text-texto">{cuenta.numero}</span><Insignia tono={cuenta.tono}>{cuenta.texto}</Insignia></p>
          <p className="text-sm text-texto">Hasta el {diaEnPalabras(vencimiento.declaracion)}.</p>
          {a.estimacion.regimen === 'nrus' ? null : <p className="text-sm text-texto-suave">Registros (SIRE): {diaEnPalabras(vencimiento.registros)}.</p>}
        </>
      ) : <p className="text-sm text-texto">{sinVencimiento}</p>}
    </div>
  );
}

/** Qué tan completo está el dato, siempre a la vista: la cifra vale lo que valga esto. */
function Completitud({ a }: { a: TributosAnalizadosDto }) {
  const c = a.estimacion.completitud;
  const p = a.ventasConComprobantePorcentaje;
  const pedidos = c.pedidosSinComprobante === null ? null : c.pedidosSinComprobante === 0 ? 'ningún pedido sin comprobante' : `${c.pedidosSinComprobante} ${c.pedidosSinComprobante === 1 ? 'pedido' : 'pedidos'} sin comprobante`;
  return (
    <div className={BLOQUE}>
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium text-texto-suave">Qué tan completo está <Insignia tono={c.completo ? 'exito' : 'aviso'}>{c.completo ? 'Ventas completas' : 'Faltan ventas'}</Insignia></h3>
      {p === null ? null : (
        <>
          <p className="text-sm text-texto"><span className="font-titulo text-2xl font-semibold">{p} %</span> de lo vendido tiene comprobante</p>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-superficie-alta"><div className={`h-full rounded-full ${p === 100 ? 'bg-exito' : 'bg-aviso'}`} style={{ width: `${p}%` }} /></div>
        </>
      )}
      <p className="text-sm break-words text-texto-suave">{[`${c.ventasAnotadas} ${c.ventasAnotadas === 1 ? 'venta anotada' : 'ventas anotadas'}`, `${c.comprasAnotadas} ${c.comprasAnotadas === 1 ? 'compra anotada' : 'compras anotadas'}`, pedidos].filter(Boolean).join(' · ')}</p>
    </div>
  );
}

/** La respuesta a «¿cuánto me toca pagar?» de un vistazo. Con ventas incompletas la cifra grande es una proyección, y lo dice. */
export function CuantoTocaPagar({ a }: { a: TributosAnalizadosDto }) {
  const x = a.escenarios.find((e) => e.clave === a.principal);
  const cierre = a.escenarios.find((e) => e.clave === 'proyeccion');
  const t = a.estimacion;
  const proyectada = x?.rotulo === 'Proyección';
  return (
    <section aria-labelledby="cuanto-toca" className="flex flex-col gap-4 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="cuanto-toca" className="font-titulo text-lg font-semibold text-texto">Lo que toca pagar de {mesLargo(a.mes)}</h2>
        {x ? <Insignia tono={proyectada ? 'info' : 'aviso'}>{x.rotulo}</Insignia> : null}
        {t.enCurso ? <Insignia>En curso</Insignia> : null}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr_1fr] lg:items-start">
        <div className="flex min-w-0 flex-col gap-3">
          {x?.cifra ? (
            <>
              <p className="font-titulo text-[clamp(2.25rem,11vw,3.25rem)] leading-none font-semibold tracking-tight break-words text-texto">{formatearSoles(x.cifra.totalAPagarCentimos)}</p>
              <p className="text-sm text-texto-suave">{proyectada ? `${x.nombre}. No es lo que se declara: con lo anotado todavía no se puede dar una cifra.` : t.enCurso ? 'Con lo anotado hasta hoy: el mes todavía no termina.' : 'Con todo lo anotado del mes.'}</p>
              <Composicion cifra={x.cifra} hueca={proyectada} />
              {cierre?.cifra && cierre.clave !== x.clave ? <p className="text-sm text-texto">Al cierre del mes podría ser <strong className="font-semibold">{formatearSoles(cierre.cifra.totalAPagarCentimos)}</strong> <span className="text-texto-suave">(Proyección, confianza {cierre.confianza?.nivel})</span>.</p> : null}
            </>
          ) : t.estado === 'no_calcula' ? <p className="text-sm text-texto">El {NOMBRES_DE_REGIMEN[t.regimen]} paga una cuota fija al mes: aquí no se calcula.</p> : null}
          {t.estado === 'incompleto' ? <SinCifra falta={t.completitud.falta} mes={a.mes} /> : null}
        </div>
        <Vencimiento a={a} />
        <Completitud a={a} />
      </div>
      <p className="text-sm text-texto-suave">{proyectada ? SELLO_DE_PROYECCION : t.sello}</p>
    </section>
  );
}

/** El mes anterior sigue a tiempo de declararse: es lo primero que toca pagar. */
export function AvisoDelMesAnterior({ a }: { a: TributosAnalizadosDto }) {
  if (!a.porDeclarar) return null;
  return (
    <p role="status" className="rounded-control border border-aviso/40 bg-aviso/10 p-3 text-sm text-texto">
      Antes toca {mesLargo(a.porDeclarar.mes)}: se declara y paga hasta el {diaEnPalabras(a.porDeclarar.vence)}. <Link to={`/tributos?mes=${a.porDeclarar.mes}`} className="font-medium text-accion underline">Ver cuánto toca de ese mes</Link>
    </p>
  );
}
