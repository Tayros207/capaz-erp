import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatearSoles, type ResumenDeRegistroDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Cifra, GrupoDeCifras } from '../../shared/ui/cifra.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { cargarResumenDeDinero, cargarResumenDePedidos, type Periodo } from './api.ts';
import { CLAVE_REPORTES } from './claves.ts';
import { partesPorCategoria, type Parte } from './resumen-logica.ts';

// «¿Cómo me fue?» en pocas cifras y palabras de todos los días; el detalle completo va debajo.

const ENLACE = 'text-sm font-medium text-accion underline underline-offset-2';

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-3">
      <h2 className="font-titulo text-lg font-semibold text-texto">{titulo}</h2>
      {children}
    </section>
  );
}

function Cargando({ titulo, error, alReintentar }: { titulo: string; error: Error | null; alReintentar: () => void }) {
  return (
    <Seccion titulo={titulo}>
      {error ? (
        <EstadoVacio titulo="No pudimos cargar este resumen" descripcion={error.message} icono="caja" accion={<Boton onClick={alReintentar}>Reintentar</Boton>} />
      ) : (
        <div aria-busy="true" aria-label={`Cargando ${titulo.toLowerCase()}`}><Esqueleto className="h-24" /></div>
      )}
    </Seccion>
  );
}

function Barras({ titulo, partes, vacio }: { titulo: string; partes: Parte[]; vacio: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h3 className="text-sm font-medium text-texto-suave">{titulo}</h3>
      {partes.length === 0 ? <p className="text-sm text-texto-suave">{vacio}</p> : (
        <ul className="flex flex-col gap-2">
          {partes.map((p) => (
            <li key={p.nombre} className="flex flex-col gap-1">
              <span className="flex justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{p.nombre}</span>
                <span className="shrink-0 font-medium tabular-nums">{formatearSoles(p.totalCentimos)}</span>
              </span>
              <span aria-hidden="true" className="block h-2 rounded-full bg-accion" style={{ width: `${Math.max(2, p.largo)}%` }} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Lo que está pendiente a la fecha de hoy, no del período elegido. */
function Pendiente({ r }: { r: ResumenDeRegistroDto }) {
  const vencidas = (n: number) => `${n} ${n === 1 ? 'vencida' : 'vencidas'}`;
  return (
    <>
      <h3 className="text-sm font-medium text-texto-suave">Pendiente a hoy</h3>
      <p className="text-sm text-texto-suave">
        Solo cuenta lo ya anotado: lo que espera tu «sí» en la <Link to="/bandeja" className={ENLACE}>Bandeja</Link> no se suma.
      </p>
      <GrupoDeCifras etiqueta="Deudas pendientes a hoy">
        <Cifra etiqueta="Te deben" valor={formatearSoles(r.porCobrarCentimos)} tono={r.vencidasPorCobrar > 0 ? 'peligro' : 'neutro'}
          ayuda={r.vencidasPorCobrar > 0 ? `${formatearSoles(r.vencidasPorCobrarCentimos)} en ${vencidas(r.vencidasPorCobrar)}` : 'Nada vencido'} />
        <Cifra etiqueta="Debes" valor={formatearSoles(r.porPagarCentimos)} tono={r.vencidasPorPagar > 0 ? 'peligro' : 'neutro'}
          ayuda={r.vencidasPorPagar > 0 ? vencidas(r.vencidasPorPagar) : 'Nada vencido'} />
      </GrupoDeCifras>
      <p className="flex gap-4">
        <Link to="/m/registro/por-cobrar" className={ENLACE}>Ver quién te debe</Link>
        <Link to="/m/registro/por-pagar" className={ENLACE}>Ver lo que debes</Link>
      </p>
    </>
  );
}

export function ResumenDeDinero({ periodo }: { periodo: Periodo }) {
  const q = useQuery({ queryKey: [...CLAVE_REPORTES, 'dinero', periodo.desde, periodo.hasta], queryFn: async () => datosOError(await cargarResumenDeDinero(periodo)) });
  if (!q.data) return <Cargando titulo="Dinero" error={q.error} alReintentar={() => void q.refetch()} />;
  const r = q.data;
  return (
    <Seccion titulo="Dinero">
      <GrupoDeCifras etiqueta="Dinero del período">
        <Cifra etiqueta="Entró" valor={formatearSoles(r.ingresosCentimos)} tono="exito" />
        <Cifra etiqueta="Salió" valor={formatearSoles(r.egresosCentimos)} />
        <Cifra etiqueta="Te quedó" valor={formatearSoles(r.netoCentimos)} tono={r.netoCentimos < 0 ? 'peligro' : 'neutro'} ayuda="Entró menos salió; no es la ganancia." />
      </GrupoDeCifras>
      <div className="grid gap-3 lg:grid-cols-2">
        <Barras titulo="En qué salió" partes={partesPorCategoria(r.porCategoria, 'egreso')} vacio="No salió dinero en este período." />
        <Barras titulo="De dónde entró" partes={partesPorCategoria(r.porCategoria, 'ingreso')} vacio="No entró dinero en este período." />
      </div>
      <Pendiente r={r} />
    </Seccion>
  );
}

export function ResumenDePedidos({ periodo }: { periodo: Periodo }) {
  const q = useQuery({ queryKey: [...CLAVE_REPORTES, 'pedidos', periodo.desde, periodo.hasta], queryFn: async () => datosOError(await cargarResumenDePedidos(periodo)) });
  if (!q.data) return <Cargando titulo="Pedidos" error={q.error} alReintentar={() => void q.refetch()} />;
  const r = q.data;
  return (
    <Seccion titulo="Pedidos">
      <GrupoDeCifras etiqueta="Pedidos del período">
        <Cifra etiqueta="Confirmados" valor={r.confirmados.toLocaleString('es-PE')} ayuda={formatearSoles(r.totalConfirmadoCentimos)} />
        <Cifra etiqueta="Entregados" valor={r.entregados.toLocaleString('es-PE')} />
        <Cifra etiqueta="Pedidos atrasados" valor={r.atrasados.toLocaleString('es-PE')} tono={r.atrasados > 0 ? 'peligro' : 'neutro'} ayuda="A hoy; incluye los listos sin recoger." />
      </GrupoDeCifras>
      <p><Link to="/m/ordenes" className={ENLACE}>Ver pedidos</Link></p>
    </Seccion>
  );
}
