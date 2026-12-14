import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { esBorradorTrasContenidoExterno, type Borrador } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { CLAVE_CAPTURA, verDeuda } from '../captura/api.ts';
import { esCambioExterno } from '../externo/logica-cambio.ts';
import { VistaDelCambio } from '../externo/vista-del-cambio.tsx';
import { clavesCorregidas, cuentaDeLaPropuesta, esIdDePersona, filasDeArgumentos, filasParaLeer, referenciaLegible } from './logica.ts';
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

/** De quién es la cuenta sobre la que se propone algo, y cuál es. */
function CuentaPropuesta({ id }: { id: string }) {
  const deuda = useQuery({ queryKey: [...CLAVE_CAPTURA, 'deuda', id], queryFn: async () => datosOError(await verDeuda(id)), staleTime: 30_000 });
  const d = deuda.data;
  if (!d) return null;
  return (
    <>
      <Dato etiqueta={d.tipo === 'por_pagar' ? 'Proveedor' : 'Cliente'} valor={d.contactoNombre} corregido={false} />
      <Dato etiqueta="Cuenta" valor={`${d.codigo} · ${d.concepto}`} corregido={false} />
    </>
  );
}

/** Lo que el borrador propone, para quien va a decidir (sin editar). */
export function LecturaDeLaPropuesta({ b }: { b: Borrador }) {
  if (esCambioExterno(b.herramienta)) return <VistaDelCambio args={b.args} estado={b.estado} />;
  const filas = filasParaLeer(b.args);
  // Sin filas que leer no es lo mismo que sin datos: una propuesta puede traer solo códigos internos.
  const sinDatos = filasDeArgumentos(b.args).length === 0;
  const corregidas = clavesCorregidas(b.args, b.argsOriginales);
  const cuenta = cuentaDeLaPropuesta(b.herramienta, b.args);
  if (filas.length === 0 && !cuenta) return <p className="text-texto-suave">{sinDatos ? 'Este borrador no trae datos todavía. Corrígelo antes de aprobar.' : 'Lo que se va a hacer es lo que dice el título.'}</p>;
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {cuenta ? <CuentaPropuesta id={cuenta} /> : null}
      {filas.map((f) => (
        <Dato
          key={f.clave}
          etiqueta={f.etiqueta}
          valor={esIdDePersona(f) ? <NombreDeCliente id={f.valor} /> : f.valor}
          corregido={corregidas.has(f.clave)}
        />
      ))}
    </dl>
  );
}

export function OrigenDelBorrador({ b }: { b: Borrador }) {
  // La referencia interna no le dice nada a nadie: para lo propuesto tras leer algo de fuera se dice con palabras.
  const referencia = esBorradorTrasContenidoExterno(b.origenRef) ? 'El asistente, después de leer contenido de fuera' : referenciaLegible(b.origenRef);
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
