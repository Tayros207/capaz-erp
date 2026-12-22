import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatearSoles, type PagoAlPersonalDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { listarPagos, verAcuerdo } from './api-pagos.ts';
import { CLAVE_PERSONAL } from './claves.ts';
import { FormularioDeAcuerdo } from './formulario-de-acuerdo.tsx';
import { formatearDia } from './logica.ts';
import { ETIQUETA_DE_PAGO, textoDeAcuerdo, TONO_DE_PAGO } from './logica-pagos.ts';
import { textoDelPago } from './logica-pagos-control.ts';

// En la ficha del colaborador: «Cómo se le paga» y sus últimos pagos. Solo se monta para dueño y administradores:
// quien no puede ver sueldos ni siquiera pide estos datos.

function ComoSeLePaga({ colaboradorId, nombre, archivado }: { colaboradorId: string; nombre: string; archivado: boolean }) {
  const [cambiando, setCambiando] = useState(false);
  const acuerdo = useQuery({ queryKey: [...CLAVE_PERSONAL, 'acuerdo', colaboradorId], queryFn: async () => datosOError(await verAcuerdo(colaboradorId)) });
  const vigente = acuerdo.data?.vigente ?? null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-tarjeta border border-borde bg-superficie p-4">
      <div className="flex min-w-0 flex-col">
        <span className="text-sm text-texto-suave">Cómo se le paga</span>
        <span className="font-medium text-texto">{acuerdo.isPending ? 'Cargando…' : acuerdo.isError ? 'No se pudo cargar' : vigente ? textoDeAcuerdo(vigente) : 'Todavía no dijiste cuánto gana'}</span>
      </div>
      {archivado || acuerdo.isPending || acuerdo.isError ? null : <Boton onClick={() => setCambiando(true)}>{vigente ? 'Cambiar' : 'Decir cuánto gana'}</Boton>}
      <HojaInferior abierto={cambiando} alCerrar={() => setCambiando(false)} titulo={`¿Cómo le pagas a ${nombre}?`}>
        {cambiando ? <FormularioDeAcuerdo colaboradorId={colaboradorId} acuerdo={vigente} alGuardar={() => setCambiando(false)} alCancelar={() => setCambiando(false)} /> : null}
      </HojaInferior>
    </div>
  );
}

function FilaDePago({ p }: { p: PagoAlPersonalDto }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
      <span className="flex flex-col">
        <span className="font-medium text-texto">{p.codigo ? <Link to={`/m/personal/pagos/${p.id}/constancia`} className="underline underline-offset-2">{p.codigo}</Link> : 'Por pagar'}</span>
        <span className="text-sm text-texto-suave">{textoDelPago(p)}{p.pagadoEl ? ` · pagado el ${formatearDia(p.pagadoEl)}` : ''}</span>
      </span>
      <span className="flex items-center gap-2">
        <span className={p.estado === 'anulado' ? 'tabular-nums text-texto-suave line-through' : 'font-medium tabular-nums text-texto'}>{formatearSoles(p.aPagarCentimos)}</span>
        <Insignia tono={TONO_DE_PAGO[p.estado]}>{ETIQUETA_DE_PAGO[p.estado]}</Insignia>
      </span>
    </li>
  );
}

function PagosRecientes({ colaboradorId }: { colaboradorId: string }) {
  const pagos = useQuery({ queryKey: [...CLAVE_PERSONAL, 'pagos', 'de', colaboradorId], queryFn: async () => datosOError(await listarPagos({ colaboradorId, estado: 'todos', limite: 5 })) });
  const items = pagos.data?.items ?? [];
  if (pagos.isPending) return <p className="text-texto-suave">Cargando pagos…</p>;
  if (pagos.isError) return <p className="text-texto-suave">No se pudieron cargar sus pagos.</p>;
  if (items.length === 0) return <p className="text-texto-suave">Todavía no tiene pagos registrados.</p>;
  return (
    <>
      <ul className="flex flex-col divide-y divide-borde rounded-tarjeta border border-borde bg-superficie">{items.map((p) => <FilaDePago key={p.id} p={p} />)}</ul>
      <Link to="/m/personal/pagos?ver=historial" className="self-start font-medium text-accion underline">Ver todo el historial</Link>
    </>
  );
}

export function SeccionDePagos({ colaboradorId, nombre, archivado }: { colaboradorId: string; nombre: string; archivado: boolean }) {
  return (
    <section aria-label="Pagos" className="flex flex-col gap-2">
      <h2 className="font-titulo font-semibold text-texto">Pagos</h2>
      <ComoSeLePaga colaboradorId={colaboradorId} nombre={nombre} archivado={archivado} />
      <PagosRecientes colaboradorId={colaboradorId} />
    </section>
  );
}
