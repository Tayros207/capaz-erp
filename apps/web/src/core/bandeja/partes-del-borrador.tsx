import type { ReactNode } from 'react';
import { esBorradorTrasContenidoExterno, type Borrador } from '@capaz/shared';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { esCambioExterno } from '../externo/logica-cambio.ts';
import { VistaDelCambio } from '../externo/vista-del-cambio.tsx';
import { clavesCorregidas, esObjetoPlano, filasDeArgumentos, filasParaLeer } from './logica.ts';
import { NombreDeCliente } from './nombre-de-cliente.tsx';

export function Dato({ etiqueta, valor, corregido }: { etiqueta: string; valor: ReactNode; corregido: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-sm text-texto-suave">
        {etiqueta}
        {corregido ? <span className="ml-2 font-medium text-aviso">corregido</span> : null}
      </dt>
      <dd className="whitespace-pre-line break-words text-lg font-medium text-texto">{valor}</dd>
    </div>
  );
}

/** Lo que el borrador propone, para quien va a decidir (sin editar). */
export function LecturaDeLaPropuesta({ b }: { b: Borrador }) {
  if (esCambioExterno(b.herramienta)) return <VistaDelCambio args={b.args} estado={b.estado} />;
  const filas = filasParaLeer(b.args);
  // Sin filas que leer no es lo mismo que sin datos: una propuesta puede traer solo códigos internos.
  const sinDatos = filasDeArgumentos(b.args).length === 0;
  const corregidas = clavesCorregidas(b.args, b.argsOriginales);
  if (filas.length === 0) return <p className="text-texto-suave">{sinDatos ? 'Este borrador no trae datos todavía. Corrígelo antes de aprobar.' : 'Lo que se va a hacer es lo que dice el título.'}</p>;
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {filas.map((f) => (
        <Dato
          key={f.clave}
          etiqueta={f.etiqueta}
          valor={f.clave === 'clienteId' && esObjetoPlano(b.args) && typeof b.args.clienteId === 'string' && b.args.clienteId !== '' ? <NombreDeCliente id={b.args.clienteId} /> : f.valor}
          corregido={corregidas.has(f.clave)}
        />
      ))}
    </dl>
  );
}

export function OrigenDelBorrador({ b }: { b: Borrador }) {
  // La referencia interna no le dice nada a nadie: para lo propuesto tras leer algo de fuera se dice con palabras.
  const referencia = esBorradorTrasContenidoExterno(b.origenRef) ? 'El asistente, después de leer contenido de fuera' : b.origenRef;
  return (
    <section aria-labelledby="origen" className="rounded-tarjeta border border-borde bg-superficie">
      <h2 id="origen" className="border-b border-borde px-4 py-2 font-titulo text-base font-semibold">De dónde salió</h2>
      <dl className="grid gap-3 p-4 sm:grid-cols-2">
        <Dato etiqueta="Propuesto" valor={formatearFechaHora(b.propuestoEn)} corregido={false} />
        {referencia ? <Dato etiqueta="Referencia" valor={referencia} corregido={false} /> : null}
        {b.estado !== 'pendiente' && b.resueltoEn ? <Dato etiqueta="Resuelto" valor={formatearFechaHora(b.resueltoEn)} corregido={false} /> : null}
        {b.motivoDescarte ? <Dato etiqueta="Motivo del descarte" valor={b.motivoDescarte} corregido={false} /> : null}
      </dl>
    </section>
  );
}
