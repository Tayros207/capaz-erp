import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ComprobanteDePagoDto, PagoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { formatearFechaHora } from '../../../shared/formato/fechas.ts';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { verComprobantes } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { abrirComprobante } from './descargas.ts';
import { HojaSubirComprobante } from './hoja-subir-comprobante.tsx';
import { esDataUrlDeComprobante, tamanoLegible } from './logica-comprobante.ts';
import { puedeVerArchivos, sePuedeAgregarComprobante, type PermisosDePagos } from './logica-pagos.ts';

function Comprobante({ c, nombre }: { c: ComprobanteDePagoDto; nombre: (id: string) => string }) {
  const archivo = c.archivoDataUrl && esDataUrlDeComprobante(c.archivoDataUrl) ? c.archivoDataUrl : null;
  const esImagen = archivo?.startsWith('data:image/') ?? false;
  return (
    <li className="flex flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-3">
      <p className="font-medium">{c.tipo === 'factura' ? 'Factura' : 'Comprobante de pago'}{c.numeroDeOperacion ? ` · ${c.numeroDeOperacion}` : ''}</p>
      <p className="text-sm text-texto-suave">
        {c.archivoNombre ? `${c.archivoNombre}${c.archivoCaracteres ? ` · ${tamanoLegible(c.archivoCaracteres)}` : ''} · ` : ''}
        {nombre(c.subidoPor)} · {formatearFechaHora(c.subidoEn)}
      </p>
      {esImagen && archivo ? <img src={archivo} alt={`Comprobante ${c.archivoNombre ?? ''}`.trim()} className="max-h-96 w-full rounded-control border border-borde bg-superficie-alta object-contain" /> : null}
      {archivo && !esImagen ? <Boton className="self-start" onClick={() => { if (!abrirComprobante(archivo)) notificar('No se pudo abrir el PDF. Revisa que tu navegador permita ventanas nuevas.', 'error'); }}>Abrir el PDF</Boton> : null}
    </li>
  );
}

/** Los comprobantes del pago. El archivo solo se pide (y se ve) con permiso de pagar o aprobar; sin él, solo los datos. */
export function SeccionDeComprobantes({ pago, permisos, nombre }: { pago: PagoDto; permisos: PermisosDePagos; nombre: (id: string) => string }) {
  const conArchivo = puedeVerArchivos(permisos);
  const [agregar, setAgregar] = useState(false);
  const lista = useQuery({
    queryKey: [...CLAVE_PAGOS, 'comprobantes', pago.id, conArchivo],
    queryFn: async () => datosOError(await verComprobantes(pago.id, conArchivo)).items,
  });
  return (
    <section aria-label="Comprobantes" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-titulo text-lg font-semibold">Comprobantes</h2>
        {sePuedeAgregarComprobante(pago, permisos) ? <Boton icono="mas" onClick={() => setAgregar(true)}>Agregar comprobante</Boton> : null}
      </div>
      {lista.isPending ? <Esqueleto className="h-16" /> : null}
      {lista.isError ? <p className="text-sm text-texto-suave">No pudimos cargar los comprobantes: {lista.error.message}</p> : null}
      {lista.data?.length === 0 ? <p className="text-texto-suave">Este pago todavía no tiene comprobantes.</p> : null}
      <ul className="flex flex-col gap-2">{lista.data?.map((c) => <Comprobante key={c.id} c={c} nombre={nombre} />)}</ul>
      <HojaSubirComprobante abierto={agregar} pago={pago} alCerrar={() => setAgregar(false)} />
    </section>
  );
}
