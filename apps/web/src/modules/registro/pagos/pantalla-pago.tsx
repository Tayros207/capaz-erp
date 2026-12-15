import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { formatearSoles, NOMBRES_DE_BANCO, type PagoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { formatearFechaHora } from '../../../shared/formato/fechas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { formatearDia } from '../logica.ts';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { aprobarPagos, verPago } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { contarResultado, type HojaAbierta } from './contar-resultado.ts';
import { HojasDelPanel } from './hojas-del-panel.tsx';
import { ListaDeEventos } from './lista-de-eventos.tsx';
import { TEXTO_CORTO_DE_TIPO, TEXTO_DE_ESTADO_DE_CUENTA } from './logica-cuentas.ts';
import { plazoDelPago, sePuedeAnularElPago, sePuedeAprobarElPago, sePuedeEditarElPago, sePuedeRechazarElPago, textoDeAprobaciones, type PermisosDePagos } from './logica-pagos.ts';
import { Dato, InsigniaDePago, TextoDePlazo } from './piezas.tsx';
import { SeccionDeComprobantes } from './seccion-de-comprobantes.tsx';
import { useHoy, useNombreDePersona, usePermisosDePagos } from './use-pagos.ts';

function Acciones({ p, permisos, abrir }: { p: PagoDto; permisos: PermisosDePagos; abrir: (h: HojaAbierta) => void }) {
  const [aprobando, setAprobando] = useState(false);
  async function aprobar() {
    setAprobando(true);
    const hecho = await aplicarAccion(aprobarPagos([p.id]));
    setAprobando(false);
    if (hecho) abrir(contarResultado('aprobar', hecho.datos));
  }
  return (
    <>
      {sePuedeAprobarElPago(p, permisos) ? <Boton variante="primario" cargando={aprobando} onClick={() => void aprobar()}>Aprobar</Boton> : null}
      {sePuedeRechazarElPago(p, permisos) ? <Boton onClick={() => abrir({ tipo: 'rechazar', pagos: [p] })}>Rechazar</Boton> : null}
      {sePuedeEditarElPago(p, permisos) ? <Boton onClick={() => abrir({ tipo: 'editar', pago: p })}>Editar</Boton> : null}
      {sePuedeAnularElPago(p, permisos) ? <Boton variante="peligro" onClick={() => abrir({ tipo: 'anular', pago: p })}>Anular</Boton> : null}
    </>
  );
}

function DatosDelPago({ p, nombre }: { p: PagoDto; nombre: (id: string) => string }) {
  const hoy = useHoy();
  const c = p.cuentaDestino;
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Dato nombre="Proveedor">{p.proveedorNombre}</Dato>
      <Dato nombre="Concepto">{p.concepto}</Dato>
      <Dato nombre="Monto"><span className="tabular-nums">{formatearSoles(p.montoCentimos)}</span></Dato>
      <Dato nombre="Vence"><span className="flex flex-col">{formatearDia(p.venceEn)}<TextoDePlazo plazo={plazoDelPago(p.venceEn, hoy, p.estado)} /></span></Dato>
      <Dato nombre="Deuda"><Link className="text-accion underline underline-offset-2" to={`/m/registro/deudas/${p.deudaId}`}>{p.deudaCodigo}</Link> · falta {formatearSoles(p.deudaSaldoCentimos)}</Dato>
      <Dato nombre="Cuenta de destino">
        {c ? `${NOMBRES_DE_BANCO[c.banco]} ···${c.ultimos4} · ${TEXTO_CORTO_DE_TIPO[c.tipoNumero]} · ${c.titular} (${TEXTO_DE_ESTADO_DE_CUENTA[c.estado].toLowerCase()})` : 'Sin elegir todavía'}
      </Dato>
      <Dato nombre="Programado">{nombre(p.creadoPor)} · {formatearFechaHora(p.creadoEn)}</Dato>
      <Dato nombre="Aprobaciones">{textoDeAprobaciones(p) ?? '—'}{p.aprobadores.length > 0 ? ` (${p.aprobadores.map(nombre).join(', ')})` : ''}</Dato>
      {p.loteId ? <Dato nombre="Lote"><Link className="text-accion underline underline-offset-2" to={`/m/registro/pagos/lotes/${p.loteId}`}>Ver el lote</Link></Dato> : null}
      {p.pagadoEn ? <Dato nombre="Pagado">{formatearFechaHora(p.pagadoEn)}</Dato> : null}
      {p.motivoRechazo ? <Dato nombre="Rechazado">{p.motivoRechazo}{p.rechazadoPor ? ` · ${nombre(p.rechazadoPor)}` : ''}</Dato> : null}
      {p.motivoAnulacion ? <Dato nombre="Anulado">{p.motivoAnulacion}{p.anuladoPor ? ` · ${nombre(p.anuladoPor)}` : ''}</Dato> : null}
    </dl>
  );
}

function Contenido({ p, eventos }: { p: PagoDto; eventos: Parameters<typeof ListaDeEventos>[0]['eventos'] }) {
  const permisos = usePermisosDePagos();
  const nombre = useNombreDePersona();
  const [hoja, setHoja] = useState<HojaAbierta>(null);
  return (
    <div className="flex flex-col gap-5">
      <EncabezadoDePagina
        titulo={`Pago ${p.codigo}`}
        migas={[{ texto: 'Pagos', a: '/m/registro/pagos' }, { texto: p.codigo }]}
        accionesSecundarias={<><InsigniaDePago estado={p.estado} /><Acciones p={p} permisos={permisos} abrir={setHoja} /></>}
      />
      <DatosDelPago p={p} nombre={nombre} />
      <SeccionDeComprobantes pago={p} permisos={permisos} nombre={nombre} />
      <section aria-label="Historial del pago" className="flex flex-col gap-3">
        <h2 className="font-titulo text-lg font-semibold">Historial</h2>
        <ListaDeEventos etiqueta="Historial del pago" eventos={eventos} nombre={nombre} />
        {permisos.aprobar ? <Link className="self-start text-sm font-medium text-accion underline underline-offset-2" to={`/m/registro/pagos/resumen?pago=${p.id}`}>Ver en el historial de pagos</Link> : null}
      </section>
      <HojasDelPanel hoja={hoja} alCambiar={setHoja} alTerminarSeleccion={() => undefined} />
    </div>
  );
}

/** Detalle de un pago: datos, cuenta de destino (banco y últimos 4), comprobantes e historial de hechos. */
export function PantallaPago() {
  const { id = '' } = useParams();
  const consulta = useQuery({ queryKey: [...CLAVE_PAGOS, 'pago', id], queryFn: async () => datosOError(await verPago(id)) });
  if (consulta.isPending) return <div aria-busy="true" aria-label="Cargando pago" className="flex flex-col gap-2"><Esqueleto className="h-8 w-1/2" /><Esqueleto className="h-40" /></div>;
  if (consulta.isError) return <EstadoVacio titulo="No encontramos este pago" descripcion={consulta.error.message} icono="caja" />;
  return <Contenido p={consulta.data.pago} eventos={consulta.data.eventos} />;
}
