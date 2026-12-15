import { useState } from 'react';
import { formatearSoles, type ArchivoDeComprobante, type Centimos, type PagoDto } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { cuentasVivas, ETIQUETA_DE_CUENTA, ETIQUETA_DE_MEDIO, type MedioDePago } from '../logica.ts';
import { useCuentas } from '../use-registro.ts';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { marcarPagado } from './api.ts';
import { CampoDeArchivo } from './campo-de-archivo.tsx';
import { argumentosDePagado, pagadoEnBlanco, validarPagado, type ErroresDePagado, type FormularioDePagado } from './logica-pagado.ts';
import { useHoy } from './use-pagos.ts';

type Props = { abierto: boolean; pago: PagoDto | null; alCerrar: () => void };

function Contenido({ pago, alCerrar }: { pago: PagoDto; alCerrar: () => void }) {
  const hoy = useHoy();
  const cuentas = useCuentas();
  const [form, setForm] = useState<FormularioDePagado>(() => pagadoEnBlanco(hoy));
  const [errores, setErrores] = useState<ErroresDePagado>({});
  const [enviando, setEnviando] = useState(false);
  const cambiar = (c: Partial<FormularioDePagado>) => setForm((f) => ({ ...f, ...c }));

  async function pagar() {
    const e = validarPagado(form, hoy);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setEnviando(true);
    // Un solo envío: el comprobante viaja con el pago, y la clave de idempotencia evita pagar dos veces si se repite por la red.
    const hecho = await aplicarAccion(marcarPagado(argumentosDePagado(pago.id, form)));
    setEnviando(false);
    if (!hecho) return;
    notificar(`${pago.codigo} pagado. La deuda ${hecho.datos.deuda.codigo} queda con ${formatearSoles(hecho.datos.deuda.saldoCentimos as Centimos)} por pagar.`, 'exito');
    alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void pagar(); }}>
      <p className="rounded-control border border-borde bg-superficie-alta p-3 text-sm">
        <strong className="font-semibold">{pago.proveedorNombre}</strong> · <span className="tabular-nums">{formatearSoles(pago.montoCentimos)}</span> · {pago.concepto}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Fecha en que se pagó" type="date" max={hoy} value={form.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} error={errores.fecha} />
        <CampoSelect etiqueta="Medio de pago" value={form.medioDePago} onChange={(e) => cambiar({ medioDePago: e.target.value as MedioDePago })}>
          {Object.entries(ETIQUETA_DE_MEDIO).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </CampoSelect>
      </div>
      <CampoSelect etiqueta="Cuenta de Dinero de la que salió" value={form.cuentaId} onChange={(e) => cambiar({ cuentaId: e.target.value })}>
        <option value="">La del lote (o la principal)</option>
        {cuentasVivas(cuentas.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre} · {ETIQUETA_DE_CUENTA[c.tipo]}</option>)}
      </CampoSelect>
      <Campo etiqueta="Número de operación" maxLength={60} autoComplete="off" value={form.numeroDeOperacion} onChange={(e) => cambiar({ numeroDeOperacion: e.target.value })} error={errores.numeroDeOperacion} />
      <CampoDeArchivo etiqueta="Comprobante (opcional si pones el número)" valor={form.archivo} alCambiar={(archivo: ArchivoDeComprobante | null) => cambiar({ archivo })} />
      {errores.prueba ? <p role="alert" className="text-sm font-medium text-peligro">{errores.prueba}</p> : null}
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cerrar</Boton>
        <Boton type="submit" variante="primario" cargando={enviando}>Marcar como pagado</Boton>
      </div>
    </form>
  );
}

/** Marca un pago del lote como pagado: abona la deuda, guarda el comprobante y todo en un solo envío. */
export function HojaMarcarPagado({ abierto, pago, alCerrar }: Props) {
  return (
    <HojaInferior abierto={abierto} alCerrar={alCerrar} titulo={pago ? `Marcar ${pago.codigo} como pagado` : 'Marcar como pagado'}>
      {abierto && pago ? <Contenido pago={pago} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
