import { useState } from 'react';
import { formatearSoles, NOMBRE_DE_MEDIO_AL_PERSONAL, type AdelantoDto } from '@capaz/shared';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoTextarea } from '../../shared/ui/campo-textarea.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { aplicarAccion, resolverAccion } from './acciones.ts';
import { Devoluciones, FormularioDeCuota, FormularioDeDevolucion } from './adelanto-ajustes.tsx';
import { anularAdelanto } from './api.ts';
import { ajustarAdelanto, saldarAdelanto } from './api-pagos.ts';
import { formatearDia } from './logica.ts';
import { ETIQUETA_DE_SITUACION_DE_ADELANTO, TONO_DE_SITUACION_DE_ADELANTO } from './logica-pagos.ts';
import { sePuedeAjustar, textoDeCuota } from './logica-pagos-control.ts';

type Props = {
  adelanto: AdelantoDto | null;
  puedeAnular: boolean;
  /** Dar por cerrado lo que falta (solo quien administra los pagos). */
  puedeCerrar?: boolean;
  /** Cambiar la cuota, pausar y anotar devoluciones (solo quien administra los pagos). */
  puedeAjustar?: boolean;
  alCerrar: () => void;
};
type Modo = 'anular' | 'cerrar';
type Ajuste = 'cuota' | 'devolucion';

const TEXTOS: Readonly<Record<Modo, { etiqueta: string; falta: string; hecho: string; ayuda: string }>> = {
  anular: { etiqueta: 'Motivo de la anulación', falta: 'Indica el motivo de la anulación.', hecho: 'Adelanto anulado.', ayuda: 'Para un adelanto que se registró por error.' },
  cerrar: { etiqueta: '¿Por qué ya no se descuenta?', falta: 'Indica el motivo.', hecho: 'Adelanto cerrado: ya no se descontará.', ayuda: 'Para lo que ya devolvió, se le perdona o se cobró por fuera. No se descontará de ningún pago.' },
};

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-texto-suave">{etiqueta}</dt>
      <dd className="break-words font-medium text-texto">{valor || '—'}</dd>
    </div>
  );
}

function Datos({ a }: { a: AdelantoDto }) {
  const vivo = a.estado === 'registrado';
  return (
    <dl className="grid grid-cols-2 gap-4">
      <Dato etiqueta="Colaborador" valor={a.colaboradorNombre} />
      <Dato etiqueta="Fecha" valor={`${formatearDia(a.fecha)} · ${NOMBRE_DE_MEDIO_AL_PERSONAL[a.medioDePago]}`} />
      {vivo ? <Dato etiqueta="Falta descontar" valor={formatearSoles(a.saldoCentimos)} /> : null}
      {vivo ? <Dato etiqueta="Se descuenta" valor={a.pausado ? `En pausa (${textoDeCuota(a).toLowerCase()})` : textoDeCuota(a)} /> : null}
      {a.devueltoCentimos > 0 ? <Dato etiqueta="Devuelto" valor={formatearSoles(a.devueltoCentimos)} /> : null}
      <Dato etiqueta="Motivo" valor={a.motivo} />
      {a.saldadoEn ? <Dato etiqueta="Cerrado" valor={`${formatearFechaHora(a.saldadoEn)} · ${a.motivoSaldado ?? ''}`} /> : null}
      {a.estado === 'anulado' ? <Dato etiqueta="Anulado" valor={`${a.anuladoEn ? formatearFechaHora(a.anuladoEn) : ''} · ${a.motivoAnulacion ?? ''}`} /> : null}
    </dl>
  );
}

/** Pide el motivo y, tras la confirmación del servidor, anula el adelanto o da por cerrado lo que falta. */
function ConMotivo({ adelanto, modo, alVolver, alTerminar }: { adelanto: AdelantoDto; modo: Modo; alVolver: () => void; alTerminar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);
  const t = TEXTOS[modo];
  async function enviar() {
    if (!motivo.trim()) return setError(t.falta);
    setEnviando(true);
    const r = await (modo === 'anular' ? anularAdelanto(adelanto.id, motivo.trim()) : saldarAdelanto(adelanto.id, motivo.trim()));
    setEnviando(false);
    if (await resolverAccion(r, t.hecho)) alTerminar();
  }
  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={(ev) => { ev.preventDefault(); void enviar(); }}>
      <CampoTextarea autoFocus etiqueta={t.etiqueta} filas={3} maxLength={300} value={motivo} error={error} ayuda={t.ayuda} onChange={(e) => setMotivo(e.target.value)} />
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alVolver}>Volver</Boton>
        <Boton type="submit" variante={modo === 'anular' ? 'peligro' : 'primario'} cargando={enviando}>Continuar</Boton>
      </div>
    </form>
  );
}

/** Cambiar la cuota, pausar o reanudar y anotar una devolución. */
function Ajustes({ adelanto, alPedir, alCambiar }: { adelanto: AdelantoDto; alPedir: (a: Ajuste) => void; alCambiar: (a: AdelantoDto) => void }) {
  const [pausando, setPausando] = useState(false);
  async function alternarPausa() {
    setPausando(true);
    const nuevo = await aplicarAccion(ajustarAdelanto({ id: adelanto.id, pausado: !adelanto.pausado }), adelanto.pausado ? 'Descuento reanudado.' : 'Descuento en pausa: no se propondrá hasta que lo reanudes.');
    setPausando(false);
    if (nuevo) alCambiar(nuevo);
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <Boton onClick={() => alPedir('devolucion')}>Registrar devolución</Boton>
      <Boton onClick={() => alPedir('cuota')}>Cambiar cuota</Boton>
      <Boton cargando={pausando} onClick={() => void alternarPausa()}>{adelanto.pausado ? 'Reanudar descuento' : 'Pausar descuento'}</Boton>
    </div>
  );
}

function Contenido({ adelanto: inicial, puedeAnular, puedeCerrar, puedeAjustar, alCerrar }: Omit<Props, 'adelanto'> & { adelanto: AdelantoDto }) {
  // Cada ajuste devuelve el adelanto ya actualizado: la hoja lo muestra sin esperar a que la lista de atrás se refresque.
  const [adelanto, setAdelanto] = useState(inicial);
  const [modo, setModo] = useState<Modo | Ajuste | null>(null);
  const vivo = adelanto.estado === 'registrado';
  const cambiar = (a: AdelantoDto) => {
    setAdelanto(a);
    setModo(null);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-titulo text-2xl font-semibold tabular-nums text-texto">{formatearSoles(adelanto.montoCentimos)}</span>
        <span className="flex flex-wrap gap-2">
          {adelanto.pausado && vivo && adelanto.saldoCentimos > 0 ? <Insignia tono="neutro">En pausa</Insignia> : null}
          <Insignia tono={TONO_DE_SITUACION_DE_ADELANTO[adelanto.situacion]}>{ETIQUETA_DE_SITUACION_DE_ADELANTO[adelanto.situacion]}</Insignia>
        </span>
      </div>
      <Datos a={adelanto} />
      {puedeAjustar && adelanto.devueltoCentimos > 0 ? <Devoluciones adelanto={adelanto} puedeAnular={puedeAnular} alCambiar={cambiar} /> : null}
      {modo === 'cuota' ? <FormularioDeCuota adelanto={adelanto} alVolver={() => setModo(null)} alCambiar={cambiar} /> : null}
      {modo === 'devolucion' ? <FormularioDeDevolucion adelanto={adelanto} alVolver={() => setModo(null)} alCambiar={cambiar} /> : null}
      {modo === 'anular' || modo === 'cerrar' ? <ConMotivo adelanto={adelanto} modo={modo} alVolver={() => setModo(null)} alTerminar={alCerrar} /> : null}
      {modo ? null : (
        <>
          {puedeAjustar && sePuedeAjustar(adelanto) ? <Ajustes adelanto={adelanto} alPedir={setModo} alCambiar={cambiar} /> : null}
          <div className="flex flex-col gap-2 sm:flex-row-reverse sm:flex-wrap">
            {puedeAnular && vivo ? <Boton variante="peligro" onClick={() => setModo('anular')}>Anular adelanto</Boton> : null}
            {puedeCerrar && vivo && adelanto.saldoCentimos > 0 && adelanto.situacion !== 'por_confirmar' ? <Boton onClick={() => setModo('cerrar')}>Ya no descontar</Boton> : null}
            <Boton variante="fantasma" onClick={alCerrar}>Cerrar</Boton>
          </div>
        </>
      )}
    </div>
  );
}

/** El detalle de un adelanto: cuánto falta descontar y, con permiso, ajustarlo, anularlo o darlo por cerrado. Nunca se borra. */
export function HojaDeAdelanto({ adelanto, puedeAnular, puedeCerrar = false, puedeAjustar = false, alCerrar }: Props) {
  return (
    <HojaInferior abierto={adelanto !== null} alCerrar={alCerrar} titulo={adelanto?.codigo ?? 'Adelanto'}>
      {adelanto ? <Contenido key={`${adelanto.id}-${adelanto.situacion}`} adelanto={adelanto} puedeAnular={puedeAnular} puedeCerrar={puedeCerrar} puedeAjustar={puedeAjustar} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
