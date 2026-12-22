import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatearSoles, type PagoAlPersonalDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { Icono } from '../../shared/ui/icono.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { refrescarPersonal } from './acciones.ts';
import { enviarPago } from './acciones-pagos.ts';
import { CuentaDelPago } from './cuenta-del-pago.tsx';
import { mensajeDeRechazo } from './logica.ts';
import { MEDIOS, textoDeAsistencia, textoDePeriodo, totalesDelFormulario, validarPago, type ErroresDePago, type FormularioDePago, type PagoPorHacer } from './logica-pagos.ts';
import { avisoDePeriodoIncompleto, conFaltaSugerida, textoDeFaltaSugerida, yaDescuentaFaltas } from './logica-pagos-control.ts';

type Props = { porHacer: PagoPorHacer | null; hoy: string; alCerrar: () => void };

/** Lo que se ve justo después de pagar: qué quedó hecho y los dos pasos que siguen. */
export function PagoHecho({ pago, alCerrar }: { pago: PagoAlPersonalDto; alCerrar: () => void }) {
  const navegar = useNavigate();
  return (
    <div className="flex flex-col items-center gap-3 py-2 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-exito/15 text-exito"><Icono nombre="exito" className="size-8" /></span>
      <p className="font-titulo text-xl font-semibold text-texto">Pagado · {pago.codigo}</p>
      <p className="text-texto"><span className="font-semibold tabular-nums">{formatearSoles(pago.aPagarCentimos)}</span> a {pago.colaboradorNombre}</p>
      {pago.aPagarCentimos > 0 ? (
        <p className="text-sm text-texto-suave">En tu <Link to="/bandeja" className="font-medium text-accion underline">bandeja</Link> quedó el egreso por aprobar, para que tu caja cuadre.</p>
      ) : null}
      <div className="mt-2 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <Boton variante="primario" tamano="grande" onClick={() => void navegar(`/m/personal/pagos/${pago.id}/constancia`)}>Ver constancia</Boton>
        <Boton tamano="grande" onClick={alCerrar}>Listo</Boton>
      </div>
    </div>
  );
}

type PropsDeComo = { form: FormularioDePago; errores: ErroresDePago; hoy: string; suelto: boolean; alCambiar: (c: Partial<FormularioDePago>) => void };

function ComoSePaga({ form, errores, hoy, suelto, alCambiar }: PropsDeComo) {
  return (
    <section aria-label="Cómo se le paga" className="flex flex-col gap-3 border-t border-borde pt-4">
      <Campo etiqueta={suelto ? '¿Por qué es el pago?' : 'Nota (opcional)'} maxLength={300} value={form.nota} error={errores.nota} ayuda={suelto ? undefined : 'Sale en la constancia.'} onChange={(e) => alCambiar({ nota: e.target.value })} />
      <ChipsDeFiltro etiqueta="¿Cómo le pagas?" valor={form.medio} opciones={MEDIOS} alCambiar={(medio) => alCambiar({ medio })} envolver />
      <div className="grid gap-3 sm:grid-cols-2">
        {form.medio === 'efectivo' ? null : <Campo etiqueta="N.º de operación (opcional)" inputMode="numeric" maxLength={60} value={form.operacion} onChange={(e) => alCambiar({ operacion: e.target.value })} />}
        <Campo etiqueta="Fecha de pago" type="date" max={hoy} value={form.fecha} error={errores.fecha} onChange={(e) => alCambiar({ fecha: e.target.value })} />
      </div>
    </section>
  );
}

function Pie({ aPagar, error, enviando, alGuardar, alPagar }: { aPagar: number; error?: string; enviando: 'guardar' | 'pagar' | null; alGuardar: () => void; alPagar: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium text-texto">A pagar</span>
        <span className={`font-titulo text-2xl font-semibold tabular-nums ${aPagar < 0 ? 'text-peligro' : 'text-texto'}`}>{formatearSoles(aPagar)}</span>
      </div>
      {error ? <p role="alert" className="text-sm font-medium text-peligro">{error}</p> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton tamano="grande" cargando={enviando === 'guardar'} disabled={enviando !== null} onClick={alGuardar}>Guardar para después</Boton>
        <Boton variante="primario" tamano="grande" cargando={enviando === 'pagar'} disabled={enviando !== null} onClick={alPagar}>Marcar pagado</Boton>
      </div>
    </div>
  );
}

const claveDe = (p: PagoPorHacer | null): string => (p ? `${p.colaboradorId}-${p.pendienteId ?? p.corrigeA ?? 'nuevo'}` : '');
type Estado = { clave: string; form: FormularioDePago | null; errores: ErroresDePago; enviando: 'guardar' | 'pagar' | null };
const estadoDe = (p: PagoPorHacer | null): Estado => ({ clave: claveDe(p), form: p?.inicial ?? null, errores: {}, enviando: null });

/** El formulario del pago abierto: empieza con la cuenta ya hecha y vuelve a empezar si se abre el de otra persona. */
function useFormularioDePago(porHacer: PagoPorHacer | null, hoy: string, al: { pagar: (p: PagoAlPersonalDto) => void; cerrar: () => void }) {
  const [estado, setEstado] = useState<Estado>(() => estadoDe(porHacer));
  if (estado.clave !== claveDe(porHacer)) setEstado(estadoDe(porHacer));
  const cambiar = (c: Partial<FormularioDePago>) => setEstado((e) => (e.form ? { ...e, form: { ...e.form, ...c } } : e));

  async function enviar(pagar: boolean) {
    if (!porHacer || !estado.form) return;
    const errores = validarPago(estado.form, hoy, porHacer.suelto);
    setEstado((e) => ({ ...e, errores }));
    if (Object.keys(errores).length > 0) return;
    setEstado((e) => ({ ...e, enviando: pagar ? 'pagar' : 'guardar' }));
    const { respuesta: r, guardadoId } = await enviarPago(porHacer, estado.form, pagar);
    const bien = r.ok && 'datos' in r;
    // Primero se muestra «Pago registrado»: al refrescar, la persona deja de estar por pagar y la hoja se quedaría sin nada.
    if (bien && pagar) al.pagar(r.datos);
    setEstado((e) => ({ ...e, enviando: null }));
    await refrescarPersonal();
    if (bien) {
      if (pagar) return;
      notificar('Pago guardado. Lo encuentras en «A pagar».', 'exito');
      return al.cerrar();
    }
    if (!('error' in r)) return;
    const motivo = mensajeDeRechazo(r.error.codigo, r.error.mensaje);
    notificar(pagar && guardadoId ? `La cuenta quedó guardada, pero no se marcó como pagada: ${motivo}` : motivo, 'error');
    if (guardadoId) al.cerrar();
  }
  return { ...estado, cambiar, enviar, reemplazar: (form: FormularioDePago) => setEstado((e) => ({ ...e, form })) };
}

/** Las faltas del período como sugerencia de un toque: nunca se descuentan solas. */
function FaltaSugerida({ porHacer, form, alAplicar }: { porHacer: PagoPorHacer; form: FormularioDePago; alAplicar: (f: FormularioDePago) => void }) {
  const s = porHacer.faltaSugerida;
  if (!s || yaDescuentaFaltas(form)) return null;
  return (
    <div className="flex flex-col gap-2 rounded-control border border-aviso/35 bg-aviso/10 p-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm text-texto">Tuvo {s.faltas} {s.faltas === 1 ? 'falta' : 'faltas'} en el período. ¿Se la descuentas?</span>
      <Boton className="shrink-0" onClick={() => alAplicar(conFaltaSugerida(form, s))}>{textoDeFaltaSugerida(s)}</Boton>
    </div>
  );
}

/** Pagarle a una persona: la cuenta ya viene hecha; lo normal es tocar «Marcar pagado». */
export function HojaDePago({ porHacer, hoy, alCerrar }: Props) {
  const [hecho, setHecho] = useState<PagoAlPersonalDto | null>(null);
  const cerrar = () => {
    setHecho(null);
    alCerrar();
  };
  const f = useFormularioDePago(porHacer, hoy, { pagar: setHecho, cerrar });
  const editando = !hecho && porHacer !== null && f.form !== null;
  return (
    <HojaInferior
      abierto={porHacer !== null || hecho !== null}
      alCerrar={cerrar}
      titulo={hecho ? 'Pago registrado' : `Pagar a ${porHacer?.colaboradorNombre ?? ''}`}
      pie={editando && f.form ? <Pie aPagar={totalesDelFormulario(f.form).aPagar} error={f.errores.total} enviando={f.enviando} alGuardar={() => void f.enviar(false)} alPagar={() => void f.enviar(true)} /> : undefined}
    >
      {hecho ? <PagoHecho pago={hecho} alCerrar={cerrar} /> : null}
      {editando && porHacer && f.form ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-texto-suave">{porHacer.suelto ? 'Pago suelto: aparte del sueldo del período' : `Del ${textoDePeriodo(porHacer.periodo)}`}{porHacer.asistencia ? ` · ${textoDeAsistencia(porHacer.asistencia)}` : ''}</p>
          {avisoDePeriodoIncompleto(porHacer) ? <p role="status" className="rounded-control border border-aviso/35 bg-aviso/10 p-3 text-sm text-texto">{avisoDePeriodoIncompleto(porHacer)}</p> : null}
          <FaltaSugerida porHacer={porHacer} form={f.form} alAplicar={f.reemplazar} />
          <CuentaDelPago form={f.form} errores={f.errores} alCambiar={f.cambiar} suelto={porHacer.suelto} />
          <ComoSePaga form={f.form} errores={f.errores} hoy={hoy} suelto={porHacer.suelto} alCambiar={f.cambiar} />
        </div>
      ) : null}
    </HojaInferior>
  );
}
