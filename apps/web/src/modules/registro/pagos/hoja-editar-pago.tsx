import { useState } from 'react';
import type { PagoDto } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { editarPago } from './api.ts';
import { CampoDeCuentaDestino } from './campo-de-cuenta-destino.tsx';
import { argumentosDeEdicion, edicionDe, validarEdicion, type ErroresDePago, type FormularioDeEdicion } from './logica-programar.ts';

type Props = { abierto: boolean; pago: PagoDto | null; alCerrar: () => void };

function Contenido({ pago, alCerrar }: { pago: PagoDto; alCerrar: () => void }) {
  const [form, setForm] = useState<FormularioDeEdicion>(() => edicionDe(pago));
  const [errores, setErrores] = useState<ErroresDePago>({});
  const [guardando, setGuardando] = useState(false);
  const cambiar = (c: Partial<FormularioDeEdicion>) => setForm((f) => ({ ...f, ...c }));

  async function guardar() {
    const e = validarEdicion(form);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    const args = argumentosDeEdicion(pago.id, form, pago);
    if (!args) return void notificar('No cambiaste nada.', 'info');
    setGuardando(true);
    const hecho = await aplicarAccion(editarPago(args));
    setGuardando(false);
    if (!hecho) return;
    notificar(`${pago.codigo} guardado${pago.estado === 'rechazado' ? ' y vuelve a «Por aprobar»' : ''}.`, 'exito');
    alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <p className="text-sm text-texto-suave">Proveedor: <strong className="font-semibold text-texto">{pago.proveedorNombre}</strong> · deuda {pago.deudaCodigo}</p>
      {pago.aprobadores.length > 0 || pago.estado === 'rechazado' ? (
        <p role="status" className="rounded-control border border-aviso/40 bg-aviso/10 px-3 py-2 text-sm text-texto">
          Al editar el pago, las aprobaciones que ya tenía se borran y hay que aprobarlo de nuevo.
        </p>
      ) : null}
      <Campo etiqueta="Concepto" maxLength={200} value={form.concepto} onChange={(e) => cambiar({ concepto: e.target.value })} error={errores.concepto} />
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoMonto etiqueta="Monto" valor={form.monto} alCambiar={(monto) => cambiar({ monto })} error={errores.monto} />
        <Campo etiqueta="Vence" type="date" value={form.venceEn} onChange={(e) => cambiar({ venceEn: e.target.value })} error={errores.venceEn} />
      </div>
      <CampoDeCuentaDestino proveedorId={pago.proveedorId} actual={pago.cuentaDestino} valor={form.cuentaDestinoId} alCambiar={(cuentaDestinoId) => cambiar({ cuentaDestinoId })} />
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cerrar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>Guardar cambios</Boton>
      </div>
    </form>
  );
}

/** Editar un pago pendiente o rechazado: monto, concepto, vencimiento y cuenta de destino. */
export function HojaEditarPago({ abierto, pago, alCerrar }: Props) {
  return (
    <HojaInferior abierto={abierto} alCerrar={alCerrar} titulo={pago ? `Editar ${pago.codigo}` : 'Editar pago'}>
      {abierto && pago ? <Contenido pago={pago} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
