import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatearSoles, type AdelantoDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { resolverAccion } from './acciones.ts';
import { confirmarAdelantosAnteriores, verAdelantosAnteriores } from './api-pagos.ts';
import { CLAVE_PERSONAL } from './claves.ts';
import { formatearDia } from './logica.ts';
import { resumenDeAnteriores } from './logica-pagos.ts';
import { Cargando } from './marco.tsx';

// Paso de primer uso. Los adelantos que ya estaban registrados antes de Pagos no se descuentan de nadie hasta que una
// persona diga aquí cuáles se deben todavía. Por defecto todos se dan por descontados (decisión del dueño, D4).

function Fila({ a, seDebe, alCambiar }: { a: AdelantoDto; seDebe: boolean; alCambiar: (seDebe: boolean) => void }) {
  return (
    <li>
      <label className="flex min-h-(--alto-control) cursor-pointer items-center gap-3 px-3 py-2">
        <input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-accion" checked={seDebe} onChange={(e) => alCambiar(e.target.checked)} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium text-texto">{a.colaboradorNombre}</span>
          <span className="text-sm text-texto-suave">{a.codigo} · {formatearDia(a.fecha)}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="font-medium tabular-nums text-texto">{formatearSoles(a.saldoCentimos)}</span>
          <span className={`text-sm ${seDebe ? 'font-medium text-aviso' : 'text-texto-suave'}`}>{seDebe ? 'Todavía lo debe' : 'Ya descontado'}</span>
        </span>
      </label>
    </li>
  );
}

function Lista({ items, alTerminar }: { items: AdelantoDto[]; alTerminar: () => void }) {
  const [seDeben, setSeDeben] = useState<ReadonlySet<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const r = resumenDeAnteriores(items, seDeben);
  const marcar = (id: string, si: boolean) => setSeDeben((previo) => new Set(si ? [...previo, id] : [...previo].filter((x) => x !== id)));
  async function confirmar() {
    setEnviando(true);
    const ok = await resolverAccion(confirmarAdelantosAnteriores([...seDeben]), 'Listo: los adelantos anteriores quedaron revisados.');
    setEnviando(false);
    if (ok) alTerminar();
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-texto">Estos adelantos se registraron antes de pagar desde aquí. <strong>Marca solo los que la persona todavía debe.</strong> Los demás se darán por descontados y no se le quitarán de ningún pago.</p>
      <ul className="flex flex-col divide-y divide-borde rounded-tarjeta border border-borde">
        {items.map((a) => <Fila key={a.id} a={a} seDebe={seDeben.has(a.id)} alCambiar={(si) => marcar(a.id, si)} />)}
      </ul>
      <p role="status" className="rounded-control bg-superficie-alta p-3 text-sm text-texto">
        Se darán por descontados <strong>{r.descontados}</strong> ({formatearSoles(r.descontadosCentimos)}) y quedarán por descontar <strong>{r.deben}</strong> ({formatearSoles(r.debenCentimos)}).
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="fantasma" onClick={alTerminar}>Ahora no</Boton>
        <Boton variante="primario" tamano="grande" cargando={enviando} onClick={() => void confirmar()}>Confirmar</Boton>
      </div>
    </div>
  );
}

export function PasoAdelantosAnteriores({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  const consulta = useQuery({ queryKey: [...CLAVE_PERSONAL, 'adelantos-anteriores'], queryFn: async () => datosOError(await verAdelantosAnteriores()), enabled: abierto });
  return (
    <HojaInferior abierto={abierto} alCerrar={alCerrar} titulo="Adelantos anteriores" alta>
      {!abierto ? null : consulta.isPending ? (
        <Cargando etiqueta="Cargando adelantos anteriores" />
      ) : consulta.isError ? (
        <EstadoVacio titulo="No pudimos cargar los adelantos" descripcion={consulta.error.message} icono="caja" accion={<Boton onClick={() => void consulta.refetch()}>Reintentar</Boton>} />
      ) : consulta.data.items.length === 0 ? (
        <EstadoVacio titulo="No queda nada por revisar" icono="check" accion={<Boton onClick={alCerrar}>Cerrar</Boton>} />
      ) : (
        <Lista items={consulta.data.items} alTerminar={alCerrar} />
      )}
    </HojaInferior>
  );
}
