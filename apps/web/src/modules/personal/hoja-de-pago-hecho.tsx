import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formatearSoles, NOMBRE_DE_MEDIO_AL_PERSONAL, type PagoAlPersonalDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoTextarea } from '../../shared/ui/campo-textarea.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { resolverAccion } from './acciones.ts';
import { anularPago, descartarPago } from './api-pagos.ts';
import { ComprobanteDelPago } from './comprobante-del-pago.tsx';
import { formatearDia } from './logica.ts';
import { ETIQUETA_DE_PAGO, filasDeLaCuenta, quedaPorDescontar, textoDePeriodo, TONO_DE_PAGO } from './logica-pagos.ts';

type Props = { pago: PagoAlPersonalDto | null; puedeAnular: boolean; alCerrar: () => void; /** «Corregir»: recibe el pago ya anulado para abrir el nuevo lleno. */ alCorregir: (anulado: PagoAlPersonalDto) => void };

function Dato({ etiqueta, valor, ancho = false }: { etiqueta: string; valor: string | null; ancho?: boolean }) {
  return (
    <div className={ancho ? 'col-span-2 flex flex-col gap-0.5' : 'flex flex-col gap-0.5'}>
      <dt className="text-sm text-texto-suave">{etiqueta}</dt>
      <dd className="break-words font-medium text-texto">{valor || '—'}</dd>
    </div>
  );
}

function Cuenta({ pago }: { pago: PagoAlPersonalDto }) {
  const queda = quedaPorDescontar(pago);
  return (
    <section aria-label="La cuenta" className="flex flex-col gap-1">
      <ul className="flex flex-col divide-y divide-borde rounded-tarjeta border border-borde">
        {filasDeLaCuenta(pago).map((f, i) => (
          <li key={`${i}-${f.concepto}`} className="flex items-baseline justify-between gap-3 px-3 py-2">
            <span className="min-w-0 break-words text-texto">{f.concepto}</span>
            <span className="shrink-0 tabular-nums text-texto">{f.monto}</span>
          </li>
        ))}
      </ul>
      {queda > 0 && pago.estado !== 'anulado' ? <p className="text-sm text-texto-suave">De sus adelantos le queda por descontar {formatearSoles(queda)}.</p> : null}
    </section>
  );
}

/** Pide el motivo y anula; con «corregir», al terminar se abre el pago nuevo ya lleno. */
function Anulacion({ pago, corregir, alVolver, alTerminar }: { pago: PagoAlPersonalDto; corregir: boolean; alVolver: () => void; alTerminar: (anulado: PagoAlPersonalDto) => void }) {
  const [motivo, setMotivo] = useState(corregir ? 'Se corrige el pago' : '');
  const [error, setError] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);
  async function anular() {
    if (!motivo.trim()) return setError('Indica el motivo de la anulación.');
    setEnviando(true);
    const r = await anularPago(pago.id, motivo.trim());
    setEnviando(false);
    if ((await resolverAccion(r, corregir ? 'Pago anulado. Ahora corrígelo y márcalo pagado.' : 'Pago anulado.')) && 'ok' in r && r.ok && 'datos' in r) alTerminar(r.datos);
  }
  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={(ev) => { ev.preventDefault(); void anular(); }}>
      {corregir ? <p className="text-sm text-texto-suave">Para corregirlo, este pago se anula y se abre uno nuevo con la misma cuenta para que la cambies.</p> : null}
      <CampoTextarea autoFocus etiqueta="Motivo de la anulación" filas={2} maxLength={300} value={motivo} error={error} onChange={(e) => setMotivo(e.target.value)} />
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alVolver}>Volver</Boton>
        <Boton type="submit" variante={corregir ? 'primario' : 'peligro'} cargando={enviando}>Continuar</Boton>
      </div>
    </form>
  );
}

function Acciones({ pago, puedeAnular, alCerrar, alPedir }: { pago: PagoAlPersonalDto; puedeAnular: boolean; alCerrar: () => void; alPedir: (modo: 'anular' | 'corregir') => void }) {
  const navegar = useNavigate();
  const [descartando, setDescartando] = useState(false);
  async function descartar() {
    setDescartando(true);
    const ok = await resolverAccion(descartarPago(pago.id), 'Pago descartado.');
    setDescartando(false);
    if (ok) alCerrar();
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
      {pago.codigo ? <Boton variante="primario" onClick={() => void navegar(`/m/personal/pagos/${pago.id}/constancia`)}>Ver constancia</Boton> : null}
      {pago.estado === 'pagado' && puedeAnular ? <Boton onClick={() => alPedir('corregir')}>Corregir</Boton> : null}
      {pago.estado === 'pagado' && puedeAnular ? <Boton variante="peligro" onClick={() => alPedir('anular')}>Anular</Boton> : null}
      {pago.estado === 'pendiente' ? <Boton variante="peligro" cargando={descartando} onClick={() => void descartar()}>Descartar</Boton> : null}
      <Boton variante="fantasma" onClick={alCerrar}>Cerrar</Boton>
    </div>
  );
}

function Contenido({ pago, puedeAnular, alCerrar, alCorregir }: Omit<Props, 'pago'> & { pago: PagoAlPersonalDto }) {
  const [modo, setModo] = useState<'anular' | 'corregir' | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`font-titulo text-2xl font-semibold tabular-nums ${pago.estado === 'anulado' ? 'text-texto-suave line-through' : 'text-texto'}`}>{formatearSoles(pago.aPagarCentimos)}</span>
        <Insignia tono={TONO_DE_PAGO[pago.estado]}>{ETIQUETA_DE_PAGO[pago.estado]}</Insignia>
      </div>
      <dl className="grid grid-cols-2 gap-4">
        <Dato etiqueta="Persona" valor={pago.colaboradorNombre} />
        {pago.tipo === 'suelto' ? <Dato etiqueta="Tipo" valor="Pago suelto" /> : <Dato etiqueta="Período" valor={textoDePeriodo({ desde: pago.periodoDesde, hasta: pago.periodoHasta })} />}
        <Dato etiqueta="Fecha de pago" valor={pago.pagadoEl ? formatearDia(pago.pagadoEl) : 'Todavía no se paga'} />
        <Dato etiqueta="Medio" valor={pago.medioDePago ? [NOMBRE_DE_MEDIO_AL_PERSONAL[pago.medioDePago], pago.numeroDeOperacion].filter(Boolean).join(' · ') : null} />
        {pago.nota ? <Dato ancho etiqueta={pago.tipo === 'suelto' ? 'Motivo' : 'Nota'} valor={pago.nota} /> : null}
        {pago.estado === 'anulado' ? <Dato ancho etiqueta="Motivo de la anulación" valor={pago.motivoAnulacion} /> : null}
      </dl>
      <Cuenta pago={pago} />
      <ComprobanteDelPago pago={pago} />
      {pago.estado === 'pendiente' ? <p className="text-sm text-texto-suave">Para pagarlo o cambiarlo, ábrelo desde «A pagar».</p> : null}
      {modo ? (
        <Anulacion pago={pago} corregir={modo === 'corregir'} alVolver={() => setModo(null)} alTerminar={(anulado) => (modo === 'corregir' ? alCorregir(anulado) : alCerrar())} />
      ) : (
        <Acciones pago={pago} puedeAnular={puedeAnular} alCerrar={alCerrar} alPedir={setModo} />
      )}
    </div>
  );
}

/** Un pago ya guardado: su cuenta, su constancia y, con permiso, anularlo o corregirlo. Nunca se borra ni se edita. */
export function HojaDePagoHecho({ pago, puedeAnular, alCerrar, alCorregir }: Props) {
  return (
    <HojaInferior abierto={pago !== null} alCerrar={alCerrar} titulo={pago?.codigo ?? 'Pago por pagar'}>
      {pago ? <Contenido key={`${pago.id}-${pago.estado}`} pago={pago} puedeAnular={puedeAnular} alCerrar={alCerrar} alCorregir={alCorregir} /> : null}
    </HojaInferior>
  );
}
