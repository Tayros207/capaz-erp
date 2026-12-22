import { useState } from 'react';
import type { AcuerdoDePagoDto, PeriodoDePago } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoMonto } from '../../shared/ui/campo-monto.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { resolverAccion } from './acciones.ts';
import { fijarAcuerdo } from './api-pagos.ts';
import { acuerdoInicial, argumentosDeAcuerdo, MEDIOS, validarAcuerdo, validarPorFalta, type FormularioDeAcuerdo as Formulario } from './logica-pagos.ts';

const CADA: ReadonlyArray<{ valor: PeriodoDePago; texto: string }> = [
  { valor: 'semanal', texto: 'Cada semana' },
  { valor: 'quincenal', texto: 'Cada quincena' },
  { valor: 'mensual', texto: 'Cada mes' },
];
const ETIQUETA_DEL_MONTO: Readonly<Record<PeriodoDePago, string>> = { semanal: '¿Cuánto gana por semana?', quincenal: '¿Cuánto gana por quincena?', mensual: '¿Cuánto gana por mes?' };

type Props = { colaboradorId: string; acuerdo?: AcuerdoDePagoDto | null; alGuardar: () => void; alCancelar: () => void };

/** «Cómo se le paga»: cada cuánto, cuánto y por qué medio. Tres datos; sirve para la primera vez y para cambiarlo. */
export function FormularioDeAcuerdo({ colaboradorId, acuerdo, alGuardar, alCancelar }: Props) {
  const [form, setForm] = useState<Formulario>(() => acuerdoInicial(acuerdo));
  const [error, setError] = useState<string | undefined>();
  const [errorDeFalta, setErrorDeFalta] = useState<string | undefined>();
  const [guardando, setGuardando] = useState(false);
  const cambiar = (c: Partial<Formulario>) => setForm((f) => ({ ...f, ...c }));

  async function guardar() {
    const e = validarAcuerdo(form);
    const eFalta = validarPorFalta(form);
    setError(e);
    setErrorDeFalta(eFalta);
    if (e || eFalta) return;
    setGuardando(true);
    const ok = await resolverAccion(fijarAcuerdo(argumentosDeAcuerdo(colaboradorId, form)), 'Guardado cómo se le paga.');
    setGuardando(false);
    if (ok) alGuardar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <ChipsDeFiltro etiqueta="¿Cada cuánto le pagas?" valor={form.periodo} opciones={CADA} alCambiar={(periodo) => cambiar({ periodo })} envolver />
      <CampoMonto autoFocus etiqueta={ETIQUETA_DEL_MONTO[form.periodo]} valor={form.monto} alCambiar={(monto) => cambiar({ monto })} error={error} ayuda="El monto completo de ese período, sin descontar nada." />
      <ChipsDeFiltro etiqueta="¿Cómo le pagas casi siempre?" valor={form.medio} opciones={MEDIOS} alCambiar={(medio) => cambiar({ medio })} envolver />
      <CampoMonto etiqueta="Descuento por cada falta (opcional)" valor={form.porFalta} alCambiar={(porFalta) => cambiar({ porFalta })} error={errorDeFalta} ayuda="Si lo escribes, al pagar te sugerimos el descuento cuando falte. Nunca se descuenta solo." />
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCancelar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>Guardar</Boton>
      </div>
    </form>
  );
}
