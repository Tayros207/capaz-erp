import type { ReactNode } from 'react';
import { Outlet } from 'react-router';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { NavegacionDeSeccion } from '../../shared/ui/navegacion-de-seccion.tsx';
import { AVISO_APAGADO_EN_SERVIDOR, puedeAdministrar, TITULO_APAGADO_EN_SERVIDOR } from './logica.ts';
import { useEstadoDelServidor } from './use-estado.ts';

const MIAS = { a: '/m/mcp', texto: 'Mis conexiones', fin: true };
const ADMINISTRAR = { a: '/m/mcp/administrar', texto: 'Administrar' };

/** Marco de «Notion y otros servicios»: lo propio para todos y la administración solo para quien puede. */
export function MarcoDeMcp() {
  const yo = useYo();
  return (
    <div className="flex flex-col gap-4">
      {puedeAdministrar(yo) ? <NavegacionDeSeccion etiqueta="Secciones de conexiones" secciones={[MIAS, ADMINISTRAR]} /> : null}
      <Outlet />
    </div>
  );
}

export function Cargando({ etiqueta }: { etiqueta: string }) {
  return (
    <div aria-busy="true" aria-label={etiqueta} className="flex flex-col gap-2">
      <Esqueleto className="h-20" />
      <Esqueleto className="h-20" />
    </div>
  );
}

export function FalloDeCarga({ titulo, mensaje, alReintentar }: { titulo: string; mensaje: string; alReintentar: () => void }) {
  return <EstadoVacio titulo={titulo} descripcion={mensaje} icono="caja" accion={<Boton onClick={alReintentar}>Reintentar</Boton>} />;
}

export function Aviso({ tono = 'aviso', children }: { tono?: 'aviso' | 'peligro'; children: string }) {
  return (
    <p role={tono === 'peligro' ? 'alert' : 'status'} className={`rounded-tarjeta border p-3 text-sm [overflow-wrap:anywhere] text-texto ${tono === 'peligro' ? 'border-peligro/40 bg-peligro/10' : 'border-aviso/40 bg-aviso/10'}`}>
      {children}
    </p>
  );
}

export function TodaviaNoDisponible({ accion }: { accion?: ReactNode }) {
  return <EstadoVacio titulo={TITULO_APAGADO_EN_SERVIDOR} descripcion={AVISO_APAGADO_EN_SERVIDOR} icono="caja" accion={accion} />;
}

/** Con las conexiones apagadas en el servidor no se ofrece nada que vaya a fallar: solo se dice que todavía no está. */
export function SiEstaDisponible({ children }: { children: ReactNode }) {
  const servidor = useEstadoDelServidor();
  if (servidor === 'comprobando') return <Cargando etiqueta="Comprobando las conexiones" />;
  return servidor === 'apagado' ? <TodaviaNoDisponible /> : children;
}
