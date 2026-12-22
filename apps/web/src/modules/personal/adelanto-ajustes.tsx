import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatearSoles, NOMBRE_DE_MEDIO_AL_PERSONAL, type AdelantoDto, type DevolucionDeAdelantoDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoMonto } from '../../shared/ui/campo-monto.tsx';
import { CampoTextarea } from '../../shared/ui/campo-textarea.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { aplicarAccion } from './acciones.ts';
import { ajustarAdelanto, anularDevolucion, listarDevoluciones, registrarDevolucion } from './api-pagos.ts';
import { CLAVE_PERSONAL } from './claves.ts';
import { diaEnZona, formatearDia } from './logica.ts';
import { MEDIOS, pagosAproximados } from './logica-pagos.ts';
import { argumentosDeCuota, argumentosDeDevolucion, cuotaInicial, devolucionInicial, validarCuota, validarDevolucion, type ErroresDeDevolucion, type FormularioDeCuota as Cuota, type FormularioDeDevolucion as Devolucion } from './logica-pagos-control.ts';

// Lo que se le hace a un adelanto después de darlo: cambiarle la cuota, pausarlo y anotar lo que la persona devuelve
// en dinero. Solo para quien administra los pagos. Cada acción devuelve el adelanto ya actualizado.

type PropsDeAjuste = { adelanto: AdelantoDto; alVolver: () => void; alCambiar: (a: AdelantoDto) => void };

const OPCIONES_DE_CUOTA: ReadonlyArray<{ valor: 'todo' | 'cuotas'; texto: string }> = [{ valor: 'todo', texto: 'Todo en el siguiente pago' }, { valor: 'cuotas', texto: 'Un monto por pago' }];

export function FormularioDeCuota({ adelanto, alVolver, alCambiar }: PropsDeAjuste) {
  const [form, setForm] = useState<Cuota>(() => cuotaInicial(adelanto));
  const [error, setError] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);
  async function guardar() {
    const e = validarCuota(form, adelanto.montoCentimos);
    setError(e);
    if (e) return;
    setEnviando(true);
    const nuevo = await aplicarAccion(ajustarAdelanto(argumentosDeCuota(adelanto.id, form)), 'Cuota cambiada.');
    setEnviando(false);
    if (nuevo) alCambiar(nuevo);
  }
  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <ChipsDeFiltro etiqueta="¿Cómo se le descuenta?" valor={form.todo ? 'todo' : 'cuotas'} opciones={OPCIONES_DE_CUOTA} alCambiar={(v) => setForm((f) => ({ ...f, todo: v === 'todo' }))} envolver />
      {form.todo ? null : <CampoMonto autoFocus etiqueta="Cuánto por pago" valor={form.cuota} error={error} ayuda={pagosAproximados(adelanto.saldoCentimos as Cuota['cuota'], form.cuota) || undefined} alCambiar={(cuota) => setForm((f) => ({ ...f, cuota }))} />}
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alVolver}>Volver</Boton>
        <Boton type="submit" variante="primario" cargando={enviando}>Guardar</Boton>
      </div>
    </form>
  );
}

export function FormularioDeDevolucion({ adelanto, alVolver, alCambiar }: PropsDeAjuste) {
  const [hoy] = useState(() => diaEnZona(new Date()));
  const [form, setForm] = useState<Devolucion>(() => devolucionInicial(adelanto, hoy));
  const [errores, setErrores] = useState<ErroresDeDevolucion>({});
  const [enviando, setEnviando] = useState(false);
  const cambiar = (c: Partial<Devolucion>) => setForm((f) => ({ ...f, ...c }));
  async function guardar() {
    const e = validarDevolucion(form, adelanto, hoy);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setEnviando(true);
    const r = await aplicarAccion(registrarDevolucion(argumentosDeDevolucion(adelanto.id, form)), 'Devolución anotada. En tu bandeja quedó el ingreso por aprobar.');
    setEnviando(false);
    if (r) alCambiar(r.adelanto);
  }
  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <p className="text-sm text-texto-suave">Para cuando te devuelve el dinero en mano, sin esperar a su pago. Baja lo que le falta descontar.</p>
      <CampoMonto autoFocus etiqueta="¿Cuánto devolvió?" valor={form.monto} error={errores.monto} alCambiar={(monto) => cambiar({ monto })} />
      <ChipsDeFiltro etiqueta="¿Cómo lo devolvió?" valor={form.medio} opciones={MEDIOS} alCambiar={(medio) => cambiar({ medio })} envolver />
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Fecha" type="date" min={adelanto.fecha} max={hoy} value={form.fecha} error={errores.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} />
        <Campo etiqueta="Nota (opcional)" maxLength={300} value={form.nota} onChange={(e) => cambiar({ nota: e.target.value })} />
      </div>
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alVolver}>Volver</Boton>
        <Boton type="submit" variante="primario" cargando={enviando}>Anotar devolución</Boton>
      </div>
    </form>
  );
}

function FilaDeDevolucion({ d, puedeAnular, alCambiar }: { d: DevolucionDeAdelantoDto; puedeAnular: boolean; alCambiar: (a: AdelantoDto) => void }) {
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);
  async function anular() {
    if (!motivo.trim()) return setError('Indica el motivo.');
    setEnviando(true);
    const r = await aplicarAccion(anularDevolucion(d.id, motivo.trim()), 'Devolución anulada.');
    setEnviando(false);
    if (r) alCambiar(r.adelanto);
  }
  return (
    <li className="flex flex-col gap-2 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className={d.anulada ? 'tabular-nums text-texto-suave line-through' : 'font-medium tabular-nums text-texto'}>{formatearSoles(d.montoCentimos)}</span>
          <span className="break-words text-sm text-texto-suave">{formatearDia(d.fecha)} · {NOMBRE_DE_MEDIO_AL_PERSONAL[d.medioDePago]}{d.nota ? ` · ${d.nota}` : ''}</span>
        </span>
        {d.anulada ? <Insignia tono="neutro">Anulada</Insignia> : puedeAnular && !anulando ? <Boton variante="fantasma" onClick={() => setAnulando(true)}>Anular</Boton> : null}
      </div>
      {d.anulada && d.motivoAnulacion ? <span className="break-words text-sm text-texto-suave">Motivo: {d.motivoAnulacion}</span> : null}
      {anulando && !d.anulada ? (
        <form noValidate className="flex flex-col gap-2" onSubmit={(ev) => { ev.preventDefault(); void anular(); }}>
          <CampoTextarea autoFocus etiqueta="Motivo de la anulación" filas={2} maxLength={300} value={motivo} error={error} onChange={(e) => setMotivo(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Boton variante="fantasma" onClick={() => setAnulando(false)}>Volver</Boton>
            <Boton type="submit" variante="peligro" cargando={enviando}>Continuar</Boton>
          </div>
        </form>
      ) : null}
    </li>
  );
}

/** Lo que la persona devolvió de este adelanto, lo más reciente primero; cada devolución se puede anular con su motivo. */
export function Devoluciones({ adelanto, puedeAnular, alCambiar }: { adelanto: AdelantoDto; puedeAnular: boolean; alCambiar: (a: AdelantoDto) => void }) {
  const consulta = useQuery({ queryKey: [...CLAVE_PERSONAL, 'devoluciones', adelanto.id], queryFn: async () => datosOError(await listarDevoluciones(adelanto.id)) });
  const items = consulta.data?.items ?? [];
  if (consulta.isPending) return <p className="text-sm text-texto-suave">Cargando devoluciones…</p>;
  if (consulta.isError) return <p className="text-sm text-texto-suave">No se pudieron cargar las devoluciones.</p>;
  if (items.length === 0) return null;
  return (
    <section aria-label="Devoluciones" className="flex flex-col gap-1">
      <h3 className="font-medium text-texto">Lo que devolvió</h3>
      <ul className="flex flex-col divide-y divide-borde rounded-tarjeta border border-borde">
        {items.map((d) => <FilaDeDevolucion key={d.id} d={d} puedeAnular={puedeAnular} alCambiar={alCambiar} />)}
      </ul>
    </section>
  );
}
