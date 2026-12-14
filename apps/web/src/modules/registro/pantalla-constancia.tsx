import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { ConstanciaDto, DeudaConAbonosDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { BarraDeImpresion, VistaPreviaDeHoja } from '../../shared/impresion/hoja-imprimible.tsx';
import { normalizarEmpresa } from '../../shared/impresion/logica-impresion.ts';
import { useDatosDeEmpresaParaImprimir } from '../../shared/impresion/usar-datos-de-empresa.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { confirmar } from '../../shared/ui/confirmar.ts';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { resolverAccion } from './acciones.ts';
import { emitirConstancia, listarConstancias, verCliente, verDeuda } from './api.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { mensajeDeConstancia } from './constancia.ts';
import { HojaDeConstancia } from './hoja-de-constancia.tsx';
import { AvisoDeEmpresa } from './pantalla-recibo.tsx';
import { enlaceDeWhatsApp } from './recibos.ts';
import { usePuedeEditar } from './use-registro.ts';

function BotonDeWhatsApp({ c, contactoId }: { c: ConstanciaDto; contactoId: string }) {
  const cliente = useQuery({ queryKey: [...CLAVE_REGISTRO, 'cliente', contactoId], queryFn: async () => datosOError(await verCliente(contactoId)) });
  const enviar = () => {
    const enlace = enlaceDeWhatsApp(cliente.data?.telefono, mensajeDeConstancia(c));
    if (!enlace) notificar('El cliente no tiene un teléfono válido registrado.', 'error');
    else window.open(enlace, '_blank', 'noopener,noreferrer');
  };
  return <Boton onClick={enviar} disabled={cliente.isPending}>Enviar por WhatsApp</Boton>;
}

/** Anula la vigente y saca otra con los datos de hoy: para corregir el documento del cliente o sumar el detalle. */
function BotonDeReemitir({ c, alTerminar }: { c: ConstanciaDto; alTerminar: () => void }) {
  const [emitiendo, setEmitiendo] = useState(false);
  const reemitir = async () => {
    const si = await confirmar('Volver a emitir la constancia', `${c.codigo} quedará anulada y saldrá una nueva, con otro número y los datos de hoy.`, { textoConfirmar: 'Volver a emitir' });
    if (!si) return;
    setEmitiendo(true);
    if (await resolverAccion(emitirConstancia(c.deudaId, true), 'Constancia emitida de nuevo.')) alTerminar();
    setEmitiendo(false);
  };
  return <Boton disabled={emitiendo} onClick={() => void reemitir()}>Volver a emitir</Boton>;
}

/** Lo que se hace con la vigente, fuera de la hoja: no se imprime. */
function AccionesDeVigente({ c, d, alReemitir }: { c: ConstanciaDto; d: DeudaConAbonosDto; alReemitir: () => void }) {
  const puedeEditar = usePuedeEditar('registro:editar');
  const faltaElDetalle = !c.trabajo && (d.origenTipo === 'pedido' || d.origenTipo === 'produccion');
  return (
    <div className="no-imprimir m-2 flex flex-col gap-2">
      {faltaElDetalle && puedeEditar ? <p role="status" className="rounded-md border border-borde bg-superficie p-3 text-sm text-texto">Esta constancia no lleva el detalle del trabajo. Vuelve a emitirla para incluirlo.</p> : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        {puedeEditar ? <BotonDeReemitir c={c} alTerminar={alReemitir} /> : null}
        <BotonDeWhatsApp c={c} contactoId={d.contactoId} />
      </div>
    </div>
  );
}

function Documento({ c }: { c: ConstanciaDto }) {
  const { datos } = useDatosDeEmpresaParaImprimir();
  const empresa = normalizarEmpresa(datos);
  return (
    <>
      <AvisoDeEmpresa razonSocial={empresa.razonSocial} ruc={empresa.ruc} />
      <VistaPreviaDeHoja>
        <HojaDeConstancia c={c} datos={datos} />
      </VistaPreviaDeHoja>
    </>
  );
}

function SinConstancia({ d }: { d: DeudaConAbonosDto }) {
  const puedeEditar = usePuedeEditar('registro:editar');
  const [emitiendo, setEmitiendo] = useState(false);
  const volver = <Link to={`/m/registro/deudas/${d.id}`} className="font-medium text-accion underline">Volver a la deuda</Link>;
  if (d.tipo !== 'por_cobrar' || d.estado !== 'pagada') {
    return <EstadoVacio titulo="Todavía no corresponde" descripcion="La constancia de cancelación se emite cuando lo que te deben queda con saldo cero." icono="caja" accion={volver} />;
  }
  if (!puedeEditar) return <EstadoVacio titulo="Sin constancia emitida" descripcion="Pídele a quien registra los cobros que la emita." icono="caja" accion={volver} />;
  const emitir = async () => {
    setEmitiendo(true);
    await resolverAccion(emitirConstancia(d.id), 'Constancia emitida.');
    setEmitiendo(false);
  };
  return (
    <EstadoVacio
      titulo={`${d.codigo} está cancelada`}
      descripcion={`Al emitir la constancia de ${d.contactoNombre} se le asigna un número y quedan anotados sus pagos.`}
      icono="caja"
      accion={<div className="flex flex-col items-center gap-3"><Boton variante="primario" tamano="grande" disabled={emitiendo} onClick={() => void emitir()}>Emitir constancia</Boton>{volver}</div>}
    />
  );
}

/** `/m/registro/deudas/:id/constancia`: la constancia vigente (o, con `?ver=`, una anterior) lista para imprimir o enviar. */
export function PantallaConstancia() {
  const { id = '' } = useParams();
  const [parametros] = useSearchParams();
  const navegar = useNavigate();
  const deuda = useQuery({ queryKey: [...CLAVE_REGISTRO, 'deuda', id], queryFn: async () => datosOError(await verDeuda(id)) });
  const constancias = useQuery({ queryKey: [...CLAVE_REGISTRO, 'constancias', id], queryFn: async () => datosOError(await listarConstancias(id)) });
  if (deuda.isPending || constancias.isPending) return <div aria-busy="true" aria-label="Cargando constancia" className="flex flex-col gap-2 p-4"><Esqueleto className="h-8 w-1/2" /><Esqueleto className="h-40" /></div>;
  const fallo = deuda.error ?? constancias.error;
  if (fallo || !deuda.data || !constancias.data) return <EstadoVacio titulo="No pudimos abrir la constancia" descripcion={fallo?.message} icono="caja" />;
  const ver = parametros.get('ver');
  const c = constancias.data.items.find((x) => (ver ? x.id === ver : x.estado === 'vigente'));
  if (!c) return <SinConstancia d={deuda.data} />;
  // Ya no dice lo mismo que el trabajo: no se muestra para que nadie la imprima ni la mande.
  if (c.estado === 'vigente' && constancias.data.descuadre) {
    const volver = <Link to={`/m/registro/deudas/${id}`} className="font-medium text-accion underline">Volver a la deuda</Link>;
    return <EstadoVacio titulo={`No entregues la ${c.codigo}`} descripcion={constancias.data.descuadre} icono="caja" accion={volver} />;
  }
  return (
    <div className="flex flex-col">
      <BarraDeImpresion onVolver={() => void navegar(`/m/registro/deudas/${id}`)} etiquetaVolver="Volver a la deuda" />
      {c.estado === 'vigente' ? <AccionesDeVigente c={c} d={deuda.data} alReemitir={() => void navegar(`/m/registro/deudas/${id}/constancia`, { replace: true })} /> : null}
      <Documento c={c} />
    </div>
  );
}
