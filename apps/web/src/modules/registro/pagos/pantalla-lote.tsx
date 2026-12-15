import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { formatearSoles, type LoteDePagoDto, type PagoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { formatearFechaHora } from '../../../shared/formato/fechas.ts';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Cifra, GrupoDeCifras } from '../../../shared/ui/cifra.tsx';
import type { Columna } from '../../../shared/ui/datos/lista-tipos.ts';
import { Lista } from '../../../shared/ui/datos/lista.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { HojaMotivo } from '../hoja-motivo.tsx';
import { formatearDia } from '../logica.ts';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { anularLote, exportarLote, marcarFallido, sacarPagoDelLote, verLote } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { descargarCsv } from './descargas.ts';
import { HojaMarcarPagado } from './hoja-marcar-pagado.tsx';
import { ListaDeEventos } from './lista-de-eventos.tsx';
import { accionesDePagoDeLote, faltaPorPagarDelLote, sePuedeAnularElLote, sePuedeExportarElLote, textoDeCantidadDePagos, textoDeCuentaPagadora } from './logica-lotes.ts';
import type { PermisosDePagos } from './logica-pagos.ts';
import { Dato, InsigniaDeLote, InsigniaDePago } from './piezas.tsx';
import { useNombreDePersona, usePermisosDePagos } from './use-pagos.ts';

type Hoja = { tipo: 'pagado' | 'fallo' | 'sacar'; pago: PagoDto } | { tipo: 'anular' } | null;

function columnasDelLote(lote: LoteDePagoDto, permisos: PermisosDePagos, abrir: (h: NonNullable<Hoja>) => void): Array<Columna<PagoDto>> {
  return [
    { id: 'proveedor', titulo: 'Proveedor', principal: true, celda: (p) => <span className="flex flex-col"><span>{p.proveedorNombre}</span><Link to={`/m/registro/pagos/${p.id}`} onClick={(e) => e.stopPropagation()} className="text-xs font-normal text-accion underline underline-offset-2">{p.codigo}</Link></span> },
    { id: 'concepto', titulo: 'Concepto', celda: (p) => p.concepto },
    { id: 'monto', titulo: 'Monto', alinear: 'derecha', celda: (p) => <span className="font-semibold tabular-nums">{formatearSoles(p.montoCentimos)}</span> },
    { id: 'estado', titulo: 'Estado', celda: (p) => <InsigniaDePago estado={p.estado} /> },
    {
      id: 'acciones', titulo: 'Acciones', alinear: 'derecha',
      celda: (p) => {
        const a = accionesDePagoDeLote(p, lote, permisos);
        return (
          <span className="flex flex-wrap justify-end gap-2">
            {a.marcarPagado ? <Boton variante="primario" aria-label={`Marcar ${p.codigo} como pagado`} onClick={() => abrir({ tipo: 'pagado', pago: p })}>Marcar pagado</Boton> : null}
            {a.fallo ? <Boton aria-label={`${p.codigo} falló`} onClick={() => abrir({ tipo: 'fallo', pago: p })}>Falló</Boton> : null}
            {a.sacar ? <Boton variante="fantasma" aria-label={`Sacar ${p.codigo} del lote`} onClick={() => abrir({ tipo: 'sacar', pago: p })}>Sacar del lote</Boton> : null}
          </span>
        );
      },
    },
  ];
}

function Cabecera({ lote, permisos, abrir }: { lote: LoteDePagoDto; permisos: PermisosDePagos; abrir: (h: NonNullable<Hoja>) => void }) {
  const navegar = useNavigate();
  const [exportando, setExportando] = useState(false);
  async function exportar() {
    setExportando(true);
    // Crítica: el servidor pide primero la confirmación. El contenido (con números de cuenta) no se guarda: se baja y se descarta.
    const hecho = await aplicarAccion(exportarLote(lote.id));
    setExportando(false);
    if (!hecho) return;
    descargarCsv(hecho.datos.archivo);
    notificar(`Se bajó ${hecho.datos.archivo.nombre}. Queda registrado quién exportó el lote.`, 'exito');
  }
  const exportable = sePuedeExportarElLote(lote, permisos);
  return (
    <EncabezadoDePagina
      titulo={`Lote ${lote.codigo}`}
      migas={[{ texto: 'Pagos', a: '/m/registro/pagos?pestana=lotes' }, { texto: lote.codigo }]}
      accionesSecundarias={
        <>
          <InsigniaDeLote estado={lote.estado} />
          {exportable ? <Boton cargando={exportando} onClick={() => void exportar()}>Exportar CSV</Boton> : null}
          {exportable ? <Boton onClick={() => void navegar(`/m/registro/pagos/lotes/${lote.id}/imprimir`)}>Vista imprimible</Boton> : null}
          {sePuedeAnularElLote(lote, permisos) ? <Boton variante="peligro" onClick={() => abrir({ tipo: 'anular' })}>Anular lote</Boton> : null}
        </>
      }
    />
  );
}

function Contenido({ lote, pagos, eventos }: { lote: LoteDePagoDto; pagos: PagoDto[]; eventos: Parameters<typeof ListaDeEventos>[0]['eventos'] }) {
  const permisos = usePermisosDePagos();
  const nombre = useNombreDePersona();
  const [hoja, setHoja] = useState<Hoja>(null);
  const cerrar = () => setHoja(null);
  const pago = hoja && 'pago' in hoja ? hoja.pago : null;
  return (
    <div className="flex flex-col gap-5">
      <Cabecera lote={lote} permisos={permisos} abrir={setHoja} />
      <GrupoDeCifras etiqueta="Cifras del lote">
        <Cifra etiqueta="Total del lote" valor={formatearSoles(lote.totalCentimos)} ayuda={textoDeCantidadDePagos(lote.cantidadDePagos)} />
        <Cifra etiqueta="Pagado" valor={formatearSoles(lote.totalPagadoCentimos)} tono={lote.totalPagadoCentimos > 0 ? 'exito' : 'neutro'} ayuda={`${lote.cantidadPagados} de ${lote.cantidadDePagos}`} />
        <Cifra etiqueta="Falta pagar" valor={formatearSoles(faltaPorPagarDelLote(lote))} tono={faltaPorPagarDelLote(lote) > 0 ? 'aviso' : 'neutro'} />
      </GrupoDeCifras>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Dato nombre="Fecha del lote">{formatearDia(lote.fecha)}</Dato>
        <Dato nombre="Cuenta con la que se paga">{textoDeCuentaPagadora(lote.cuentaPagadora) ?? 'Sin indicar'}</Dato>
        <Dato nombre="Sale de la cuenta de Dinero">{lote.cuentaNombre ?? 'La principal'}</Dato>
        <Dato nombre="Armado por">{nombre(lote.creadoPor)} · {formatearFechaHora(lote.creadoEn)}</Dato>
        {lote.exportadoEn ? <Dato nombre="Exportado">{lote.exportadoPor ? `${nombre(lote.exportadoPor)} · ` : ''}{formatearFechaHora(lote.exportadoEn)}</Dato> : null}
        {lote.motivoAnulacion ? <Dato nombre="Anulado">{lote.motivoAnulacion}</Dato> : null}
      </dl>
      <section aria-label="Pagos del lote" className="flex flex-col gap-3">
        <h2 className="font-titulo text-lg font-semibold">Pagos del lote</h2>
        <Lista etiqueta="Pagos del lote" columnas={columnasDelLote(lote, permisos, setHoja)} filas={pagos} clave={(p) => p.id} vacio={<EstadoVacio titulo="Este lote ya no tiene pagos por pagar" icono="caja" />} />
      </section>
      <section aria-label="Historial del lote" className="flex flex-col gap-3">
        <h2 className="font-titulo text-lg font-semibold">Historial del lote</h2>
        <ListaDeEventos etiqueta="Historial del lote" eventos={eventos} nombre={nombre} />
      </section>
      <HojaMarcarPagado abierto={hoja?.tipo === 'pagado'} pago={hoja?.tipo === 'pagado' ? pago : null} alCerrar={cerrar} />
      <HojaMotivo abierto={hoja?.tipo === 'fallo'} titulo={pago ? `${pago.codigo} falló` : 'El pago falló'} etiqueta="¿Qué pasó? (el pago vuelve a «Por aprobar»)" textoEnviar="Marcar como fallido" alEnviar={async (motivo) => (pago ? (await aplicarAccion(marcarFallido(pago.id, motivo))) !== null : false)} alCerrar={cerrar} />
      <HojaMotivo abierto={hoja?.tipo === 'sacar'} titulo={pago ? `Sacar ${pago.codigo} del lote` : 'Sacar del lote'} etiqueta="Motivo para sacarlo del lote" textoEnviar="Sacar del lote" alEnviar={async (motivo) => (pago ? (await aplicarAccion(sacarPagoDelLote(lote.id, pago.id, motivo))) !== null : false)} alCerrar={cerrar} />
      <HojaMotivo abierto={hoja?.tipo === 'anular'} titulo={`Anular ${lote.codigo}`} etiqueta="Motivo para anular el lote" textoEnviar="Anular lote" alEnviar={async (motivo) => (await aplicarAccion(anularLote(lote.id, motivo))) !== null} alCerrar={cerrar} />
    </div>
  );
}

/** Detalle de un lote: total y estado, sus pagos con «Marcar pagado», «Falló» y «Sacar del lote», exportar CSV, vista imprimible y anular. */
export function PantallaLote() {
  const { id = '' } = useParams();
  const consulta = useQuery({ queryKey: [...CLAVE_PAGOS, 'lote', id], queryFn: async () => datosOError(await verLote(id)) });
  if (consulta.isPending) return <div aria-busy="true" aria-label="Cargando lote" className="flex flex-col gap-2"><Esqueleto className="h-8 w-1/2" /><Esqueleto className="h-40" /></div>;
  if (consulta.isError) return <EstadoVacio titulo="No encontramos este lote" descripcion={consulta.error.message} icono="caja" />;
  const { lote, pagos, eventos } = consulta.data;
  return <Contenido lote={lote} pagos={pagos} eventos={eventos} />;
}
