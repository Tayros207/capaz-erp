import { useState } from 'react';
import type { PagoAlPersonalDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoMonto } from '../../shared/ui/campo-monto.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { refrescarPersonal } from './acciones.ts';
import { pagarPago, prepararPago } from './api-pagos.ts';
import { PagoHecho } from './hoja-de-pago.tsx';
import { mensajeDeRechazo } from './logica.ts';
import { argumentosDePagar, MEDIOS } from './logica-pagos.ts';
import { argumentosDeSuelto, sueltoInicial, validarSuelto, type ErroresDeSuelto, type FormularioDeSuelto } from './logica-pagos-control.ts';

type Persona = { id: string; nombre: string };
type Props = { abierto: boolean; hoy: string; personas: readonly Persona[]; alCerrar: () => void };

type CamposProps = { form: FormularioDeSuelto; errores: ErroresDeSuelto; hoy: string; personas: readonly Persona[]; alCambiar: (c: Partial<FormularioDeSuelto>) => void };

function Campos({ form, errores, hoy, personas, alCambiar }: CamposProps) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texto-suave">Un pago aparte del sueldo: un bono, una gratificación o lo último de alguien que se va. No cambia el período que le toca.</p>
      <CampoSelect etiqueta="¿A quién?" value={form.colaboradorId} error={errores.colaboradorId} onChange={(e) => alCambiar({ colaboradorId: e.target.value })}>
        <option value="">Elige a la persona</option>
        {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
      </CampoSelect>
      <Campo etiqueta="¿Por qué es el pago?" maxLength={300} placeholder="Bono por la campaña" value={form.motivo} error={errores.motivo} onChange={(e) => alCambiar({ motivo: e.target.value })} />
      <CampoMonto etiqueta="Monto" valor={form.monto} error={errores.monto} alCambiar={(monto) => alCambiar({ monto })} />
      <ChipsDeFiltro etiqueta="¿Cómo le pagas?" valor={form.medio} opciones={MEDIOS} alCambiar={(medio) => alCambiar({ medio })} envolver />
      <div className="grid gap-3 sm:grid-cols-2">
        {form.medio === 'efectivo' ? null : <Campo etiqueta="N.º de operación (opcional)" inputMode="numeric" maxLength={60} value={form.operacion} onChange={(e) => alCambiar({ operacion: e.target.value })} />}
        <Campo etiqueta="Fecha de pago" type="date" max={hoy} value={form.fecha} error={errores.fecha} onChange={(e) => alCambiar({ fecha: e.target.value })} />
      </div>
    </div>
  );
}

/** Guarda el pago suelto y, si se pide, lo marca pagado. Si guardar funciona y pagar no, queda por pagar: nada se pierde. */
async function enviarSuelto(form: FormularioDeSuelto, pagar: boolean): Promise<{ pago: PagoAlPersonalDto | null; guardado: boolean; error: string | null }> {
  const preparado = await prepararPago(argumentosDeSuelto(form));
  if (!preparado.ok || !('datos' in preparado)) return { pago: null, guardado: false, error: 'error' in preparado ? mensajeDeRechazo(preparado.error.codigo, preparado.error.mensaje) : 'No se pudo guardar.' };
  if (!pagar) return { pago: null, guardado: true, error: null };
  const pagado = await pagarPago(argumentosDePagar(preparado.datos.id, form));
  if (pagado.ok && 'datos' in pagado) return { pago: pagado.datos, guardado: true, error: null };
  return { pago: null, guardado: true, error: 'error' in pagado ? mensajeDeRechazo(pagado.error.codigo, pagado.error.mensaje) : 'No se pudo marcar como pagado.' };
}

function Formulario({ hoy, personas, alPagar, alCerrar }: Omit<Props, 'abierto'> & { alPagar: (p: PagoAlPersonalDto) => void }) {
  const [form, setForm] = useState<FormularioDeSuelto>(() => sueltoInicial(hoy));
  const [errores, setErrores] = useState<ErroresDeSuelto>({});
  const [enviando, setEnviando] = useState<'guardar' | 'pagar' | null>(null);

  async function enviar(pagar: boolean) {
    const e = validarSuelto(form, hoy);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setEnviando(pagar ? 'pagar' : 'guardar');
    const r = await enviarSuelto(form, pagar);
    setEnviando(null);
    if (r.pago) alPagar(r.pago);
    await refrescarPersonal();
    if (r.pago) return;
    if (r.error) notificar(r.guardado ? `El pago quedó guardado, pero no se marcó como pagado: ${r.error}` : r.error, 'error');
    else notificar('Pago suelto guardado. Lo encuentras en «A pagar».', 'exito');
    if (r.guardado) alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void enviar(true); }}>
      <Campos form={form} errores={errores} hoy={hoy} personas={personas} alCambiar={(c) => setForm((f) => ({ ...f, ...c }))} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton tamano="grande" cargando={enviando === 'guardar'} disabled={enviando !== null} onClick={() => void enviar(false)}>Guardar para después</Boton>
        <Boton type="submit" variante="primario" tamano="grande" cargando={enviando === 'pagar'} disabled={enviando !== null}>Marcar pagado</Boton>
      </div>
    </form>
  );
}

/** Un pago aparte del período: a quién, por qué y cuánto. Tres datos y «Marcar pagado». */
export function HojaDePagoSuelto({ abierto, hoy, personas, alCerrar }: Props) {
  const [hecho, setHecho] = useState<PagoAlPersonalDto | null>(null);
  const cerrar = () => {
    setHecho(null);
    alCerrar();
  };
  return (
    <HojaInferior abierto={abierto || hecho !== null} alCerrar={cerrar} titulo={hecho ? 'Pago registrado' : 'Pago suelto'}>
      {hecho ? <PagoHecho pago={hecho} alCerrar={cerrar} /> : abierto ? <Formulario hoy={hoy} personas={personas} alPagar={setHecho} alCerrar={cerrar} /> : null}
    </HojaInferior>
  );
}
