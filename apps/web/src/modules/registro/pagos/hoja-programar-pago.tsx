import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatearSoles, type Candidata } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { SelectorDeRegistro } from '../../../shared/ui/selector-de-registro.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { buscarContactos } from '../api.ts';
import { aplicarAccion, mostrarAvisos } from './acciones-de-pagos.ts';
import { listarPagos, programarPago } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { CampoDeCuentaDestino } from './campo-de-cuenta-destino.tsx';
import {
  argumentosDeProgramar, esAvisoDeDuplicado, lineaDeCandidata, montoComprometido, pagoDeUnaDeuda, pagoEnBlanco, textoDelAvisoDeDuplicado, validarPago,
  type DeudaParaPagar, type ErroresDePago, type FormularioDePago,
} from './logica-programar.ts';
import { useHoy } from './use-pagos.ts';

type Props = { abierto: boolean; deuda: DeudaParaPagar | null; alCerrar: () => void };

function AvisoDeDuplicado({ candidatas }: { candidatas: readonly Candidata[] }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-control border border-aviso/50 bg-aviso/10 px-3 py-2 text-sm text-texto">
      <p className="font-semibold">Posible pago repetido</p>
      <p>{textoDelAvisoDeDuplicado()}</p>
      <ul className="list-disc pl-5">{candidatas.map((c) => <li key={c.id}>{lineaDeCandidata(c)}</li>)}</ul>
    </div>
  );
}

type CamposProps = { form: FormularioDePago; errores: ErroresDePago; deuda: DeudaParaPagar | null; hoy: string; comprometido: number; cambiar: (c: Partial<FormularioDePago>) => void };

function CamposDePago({ form, errores, deuda, hoy, comprometido, cambiar }: CamposProps) {
  const ayudaDeMonto = deuda ? `Falta por pagar ${formatearSoles(deuda.saldoCentimos)}${comprometido > 0 ? ` y ya hay ${formatearSoles(comprometido)} programado en otros pagos` : ''}.` : 'Todo pago se programa en soles.';
  return (
    <>
      {deuda ? (
        <p className="text-sm text-texto-suave">Proveedor: <strong className="font-semibold text-texto">{deuda.contactoNombre}</strong> · deuda {deuda.codigo}</p>
      ) : (
        <SelectorDeRegistro etiqueta="Proveedor" valor={form.proveedor} alCambiar={(proveedor) => cambiar({ proveedor, cuentaDestinoId: '' })} buscar={buscarContactos} textoSinResultados="Ningún proveedor se parece a eso" error={errores.proveedor} />
      )}
      <Campo etiqueta="Concepto" maxLength={200} value={form.concepto} onChange={(e) => cambiar({ concepto: e.target.value })} error={errores.concepto} />
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoMonto etiqueta="Monto" valor={form.monto} alCambiar={(monto) => cambiar({ monto })} error={errores.monto} ayuda={ayudaDeMonto} />
        <Campo etiqueta={deuda ? 'Vence' : 'Vence el'} type="date" min={deuda ? undefined : hoy} value={form.venceEn} onChange={(e) => cambiar({ venceEn: e.target.value })} error={errores.venceEn} />
      </div>
      <CampoDeCuentaDestino proveedorId={form.proveedor?.id} valor={form.cuentaDestinoId} alCambiar={(cuentaDestinoId) => cambiar({ cuentaDestinoId })} />
    </>
  );
}

function Contenido({ deuda, comprometido, alCerrar }: { deuda: DeudaParaPagar | null; comprometido: number; alCerrar: () => void }) {
  const hoy = useHoy();
  const [form, setForm] = useState<FormularioDePago>(() => (deuda ? pagoDeUnaDeuda(deuda, comprometido) : pagoEnBlanco()));
  const [errores, setErrores] = useState<ErroresDePago>({});
  const [duplicado, setDuplicado] = useState<readonly Candidata[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  // Un cambio en el formulario deja sin efecto el aviso: hay que volver a revisar.
  const cambiar = (c: Partial<FormularioDePago>) => { setForm((f) => ({ ...f, ...c })); setDuplicado(null); };

  async function programar() {
    const e = validarPago(form, hoy, deuda !== null, deuda ? Math.max(0, deuda.saldoCentimos - comprometido) : undefined);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setGuardando(true);
    const r = await programarPago(argumentosDeProgramar(form, deuda?.id ?? null, duplicado !== null));
    setGuardando(false);
    if (!r.ok && 'error' in r && esAvisoDeDuplicado(r.error)) return setDuplicado(r.error.candidatas ?? []);
    const hecho = await aplicarAccion(r);
    if (!hecho) return;
    notificar(`Pago ${hecho.datos.pago.codigo} programado${hecho.datos.deudaCreada ? ' (se creó la deuda por pagar)' : ''}.`, 'exito');
    mostrarAvisos(hecho.avisos);
    alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void programar(); }}>
      <CamposDePago form={form} errores={errores} deuda={deuda} hoy={hoy} comprometido={comprometido} cambiar={cambiar} />
      {duplicado ? <AvisoDeDuplicado candidatas={duplicado} /> : null}
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cerrar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>{duplicado ? 'Programar de todos modos' : 'Programar pago'}</Boton>
      </div>
    </form>
  );
}

/** Con deuda, espera a saber cuánto hay ya programado de ella para proponer el monto que queda disponible. */
function ConComprometido({ deuda, alCerrar }: { deuda: DeudaParaPagar; alCerrar: () => void }) {
  const pagos = useQuery({
    queryKey: [...CLAVE_PAGOS, 'del-proveedor', deuda.contactoId],
    queryFn: async () => datosOError(await listarPagos({ proveedorId: deuda.contactoId, limite: 100 })).items,
    staleTime: 0,
  });
  if (pagos.isPending) return <div aria-busy="true" aria-label="Cargando" className="flex flex-col gap-2"><Esqueleto className="h-10" /><Esqueleto className="h-10" /></div>;
  // Si no se pudo leer, el monto propuesto es el saldo y el servidor decide lo disponible (el monto sin tocar no viaja).
  return <Contenido deuda={deuda} comprometido={pagos.data ? montoComprometido(pagos.data, deuda.id) : 0} alCerrar={alCerrar} />;
}

/** «Programar pago» sobre una deuda por pagar, o «Nuevo pago» a un proveedor sin deuda previa (crea la deuda). */
export function HojaProgramarPago({ abierto, deuda, alCerrar }: Props) {
  return (
    <HojaInferior abierto={abierto} alCerrar={alCerrar} titulo={deuda ? `Programar pago de ${deuda.codigo}` : 'Nuevo pago a un proveedor'}>
      {abierto ? deuda ? <ConComprometido deuda={deuda} alCerrar={alCerrar} /> : <Contenido deuda={null} comprometido={0} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
