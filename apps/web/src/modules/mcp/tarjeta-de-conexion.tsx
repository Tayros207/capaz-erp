import { Link } from 'react-router';
import type { CuentaMcp, ServidorMcp } from '@capaz/shared';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { estadoDeMiConexion, fichaDeConexion, fichaEnPausa, puedeQuitar, sitioDe, type EstadoDeMiConexion } from './logica.ts';

type Props = {
  servidor: ServidorMcp;
  cuenta: CuentaMcp | undefined;
  administra: boolean;
  /** Por ahora no se puede usar (apagado en el servidor o en la empresa): solo queda quitar la cuenta. */
  enPausa: boolean;
  alConectar: () => void;
  alQuitar: () => void;
};

/** De quién es el inicio de sesión y cuándo se usó: solo texto, nunca un enlace a lo que diga la otra plataforma. */
function Detalles({ cuenta }: { cuenta: CuentaMcp }) {
  return (
    <p className="text-sm [overflow-wrap:anywhere] text-texto-suave">
      {cuenta.emisor ? `Inicio de sesión en ${sitioDe(cuenta.emisor)}. ` : ''}
      {cuenta.ultimoUsoEn ? `Último uso: ${formatearFechaHora(cuenta.ultimoUsoEn)}.` : 'Todavía no se usó.'}
    </p>
  );
}

function SinActivar({ estado, administra }: { estado: EstadoDeMiConexion; administra: boolean }) {
  if (estado !== 'sin_activar' && estado !== 'servidor_apagado') return null;
  if (!administra) return <p className="text-sm text-texto-suave">Pídeselo a tu administrador.</p>;
  return <Link to="/m/mcp/administrar" className="self-start text-sm font-semibold text-accion underline underline-offset-2">Ir a Administrar</Link>;
}

/** Una plataforma y el estado de MI cuenta en ella, con el botón que toca. */
export function TarjetaDeConexion({ servidor, cuenta, administra, enPausa, alConectar, alQuitar }: Props) {
  const estado = estadoDeMiConexion(servidor);
  const ficha = enPausa ? fichaEnPausa(puedeQuitar(servidor)) : fichaDeConexion(estado);
  return (
    <article aria-label={servidor.nombre} className="flex min-w-0 flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-titulo text-lg font-semibold [overflow-wrap:anywhere] text-texto">{servidor.nombre}</h2>
          <p className="font-mono text-xs [overflow-wrap:anywhere] text-texto-suave">{sitioDe(servidor.url)}</p>
        </div>
        <Insignia tono={ficha.tono}>{ficha.insignia}</Insignia>
      </header>
      <p className="text-sm text-texto">{ficha.texto}</p>
      {cuenta && estado === 'activa' && !enPausa ? <Detalles cuenta={cuenta} /> : null}
      {enPausa ? null : <SinActivar estado={estado} administra={administra} />}
      {ficha.boton || puedeQuitar(servidor) ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          {ficha.boton ? <Boton variante="primario" onClick={alConectar}>{ficha.boton}</Boton> : null}
          {puedeQuitar(servidor) ? <Boton onClick={alQuitar}>Quitar mi cuenta</Boton> : null}
        </div>
      ) : null}
    </article>
  );
}
