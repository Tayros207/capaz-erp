import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { OperacionMcp, ServidorMcp } from '@capaz/shared';
import { useServidoresMcp } from '../../core/externo/servidores.ts';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { BarraDeBusqueda } from '../../shared/ui/datos/barra-de-busqueda.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { filtrarOperaciones, FILTROS_DE_OPERACIONES, PROMESAS_DE_LECTURA, TITULO_DE_LECTURA, type FiltroDeOperaciones } from './logica-operaciones.ts';
import { Aviso, Cargando, FalloDeCarga, SiEstaDisponible } from './marco.tsx';
import { SoloAdministradores } from './solo-administradores.tsx';
import { TarjetaDeOperacion } from './tarjeta-de-operacion.tsx';
import { useEmpresaApagada } from './use-estado.ts';
import { useOperaciones } from './use-operaciones.ts';

/** Qué se está decidiendo, en palabras de todos los días. «Solo lectura» son dos promesas, no una. */
function Explicacion() {
  return (
    <div className="flex flex-col gap-2 text-sm text-texto-suave">
      <p>Una operación es algo que la plataforma sabe hacer: buscar, leer, crear, borrar. Lo que no revises, o dejes como «pide aprobación», nunca se envía sin que una persona lo apruebe en pantalla.</p>
      <div className="rounded-tarjeta border border-aviso/40 bg-aviso/10 p-3 text-texto">
        <p>{`«${TITULO_DE_LECTURA}»: el asistente la usa sin preguntarte. Márcala así solo si leíste su definición y cumple las dos cosas:`}</p>
        <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5">
          {PROMESAS_DE_LECTURA.map((p) => <li key={p}>{p}</li>)}
        </ul>
        <p className="mt-1.5">Si tienes dudas, déjala pidiendo aprobación.</p>
      </div>
    </div>
  );
}

function FaltaMiCuenta({ servidor }: { servidor: ServidorMcp }) {
  if (servidor.miCuenta === 'activa') return null;
  return (
    <p className="text-sm text-texto">
      Para actualizar la lista primero <Link to="/m/mcp" className="font-semibold text-accion underline underline-offset-2">conecta tu cuenta de {servidor.nombre}</Link>.
    </p>
  );
}

function Lista({ items, ocupado, alDecidir }: { items: readonly OperacionMcp[]; ocupado: boolean; alDecidir: ReturnType<typeof useOperaciones>['decidir'] }) {
  const [filtro, setFiltro] = useState<FiltroDeOperaciones>('todas');
  const [busqueda, setBusqueda] = useState('');
  const vistas = filtrarOperaciones(items, filtro, busqueda);
  if (items.length === 0) return <EstadoVacio titulo="Todavía no hay operaciones" descripcion="Pulsa «Actualizar lista» para pedírselas a la plataforma." icono="carpeta" />;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <BarraDeBusqueda valor={busqueda} onCambio={setBusqueda} etiqueta="Buscar operación" placeholder="Buscar operación…" />
      <ChipsDeFiltro etiqueta="Ver" valor={filtro} opciones={FILTROS_DE_OPERACIONES} alCambiar={setFiltro} envolver />
      <p className="text-sm text-texto-suave">{`Mostrando ${vistas.length} de ${items.length}`}</p>
      <ul className="flex flex-col gap-3">
        {vistas.map((o) => <TarjetaDeOperacion key={o.nombre} operacion={o} ocupado={ocupado} alDecidir={(d) => void alDecidir(o, d)} />)}
      </ul>
    </div>
  );
}

function Contenido({ servidor }: { servidor: ServidorMcp & { id: string } }) {
  const o = useOperaciones(servidor.id);
  const empresaApagada = useEmpresaApagada();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <EncabezadoDePagina
        titulo={`Operaciones de ${servidor.nombre}`}
        migas={[{ texto: 'Administrar', a: '/m/mcp/administrar' }, { texto: 'Operaciones' }]}
        accionPrincipal={empresaApagada ? undefined : <Boton variante="primario" cargando={o.ocupado === 'actualizar'} disabled={o.ocupado !== null} onClick={() => void o.actualizar()}>Actualizar lista</Boton>}
      />
      <Explicacion />
      {empresaApagada ? <Aviso>Tu empresa apagó las conexiones: para actualizar la lista, primero enciéndelas en «Administrar».</Aviso> : <FaltaMiCuenta servidor={servidor} />}
      {o.fallo ? <Aviso tono="peligro">{o.fallo}</Aviso> : null}
      {o.lista.data?.vistasEn ? <p className="text-sm text-texto-suave">{`Lista pedida a la plataforma el ${formatearFechaHora(o.lista.data.vistasEn)}.`}</p> : null}
      {o.lista.isPending ? <Cargando etiqueta="Cargando operaciones" /> : null}
      {o.lista.isError ? <FalloDeCarga titulo="No pudimos cargar las operaciones" mensaje={o.lista.error.message} alReintentar={() => void o.lista.refetch()} /> : null}
      {o.lista.data ? <Lista items={o.lista.data.items} ocupado={o.ocupado !== null} alDecidir={o.decidir} /> : null}
    </div>
  );
}

function Elegida() {
  const { servidorId = '' } = useParams();
  const servidores = useServidoresMcp();
  if (servidores.isPending) return <Cargando etiqueta="Cargando plataforma" />;
  if (servidores.isError) return <FalloDeCarga titulo="No pudimos cargar la plataforma" mensaje={servidores.error.message} alReintentar={() => void servidores.refetch()} />;
  const s = servidores.data.find((x) => x.id === servidorId);
  if (!s) return <EstadoVacio titulo="No encontramos esa plataforma" icono="buscar" accion={<Link to="/m/mcp/administrar" className="font-semibold text-accion underline underline-offset-2">Volver a Administrar</Link>} />;
  return <Contenido key={servidorId} servidor={{ ...s, id: servidorId }} />;
}

/** `/m/mcp/administrar/:servidorId`: revisar qué sabe hacer una plataforma y qué se usa sin preguntar. */
export function PantallaOperaciones() {
  return (
    <SoloAdministradores>
      <SiEstaDisponible>
        <Elegida />
      </SiEstaDisponible>
    </SoloAdministradores>
  );
}
