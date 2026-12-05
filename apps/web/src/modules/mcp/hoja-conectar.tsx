import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ServidorMcp } from '@capaz/shared';
import { CLAVE_MCP } from '../../core/externo/servidores.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { conectarCuenta } from './api.ts';
import { destinoDeInicioDeSesion, mensajeDeFalloDeConexion, queHaraElAsistente, sitioDe, textoDeConsentimiento } from './logica.ts';
import { Aviso } from './marco.tsx';

type Destino = { href: string; sitio: string; emisor: string };

/** Pide al servidor la dirección de inicio de sesión. La persona todavía no sale de Capaz. */
function usePreparar(servidorId: string) {
  const cliente = useQueryClient();
  const [destino, setDestino] = useState<Destino | null>(null);
  const [fallo, setFallo] = useState('');
  const [preparando, setPreparando] = useState(false);

  async function preparar() {
    setPreparando(true);
    setFallo('');
    const r = await conectarCuenta(servidorId);
    setPreparando(false);
    void cliente.invalidateQueries({ queryKey: CLAVE_MCP });
    if (r.ok && 'datos' in r) {
      const d = destinoDeInicioDeSesion(r.datos.urlDeAutorizacion);
      if (d) setDestino({ ...d, emisor: r.datos.emisor });
      else setFallo('La plataforma pidió abrir una dirección que no es segura. No se abrió nada.');
    } else if ('error' in r) setFallo(mensajeDeFalloDeConexion(r.error.codigo, r.error.mensaje));
  }

  return { destino, fallo, preparando, preparar };
}

function PasoDeSitio({ destino, alCancelar }: { destino: Destino; alCancelar: () => void }) {
  const [saliendo, setSaliendo] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-texto-suave">Vas a iniciar sesión en:</p>
        <p className="rounded-control border-2 border-accion/40 bg-accion/[0.07] p-3 font-mono text-base font-semibold [overflow-wrap:anywhere] text-texto">{destino.sitio}</p>
        {sitioDe(destino.emisor) !== destino.sitio ? <p className="text-sm [overflow-wrap:anywhere] text-texto-suave">{`Quien autoriza: ${sitioDe(destino.emisor)}`}</p> : null}
      </div>
      <p className="text-sm text-texto">Antes de escribir tu contraseña, mira que la dirección del navegador sea esa. Después de pulsar «Permitir» volverás aquí.</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="fantasma" onClick={alCancelar}>Cancelar</Boton>
        <Boton variante="primario" tamano="grande" cargando={saliendo} onClick={() => { setSaliendo(true); window.location.assign(destino.href); }}>Ir a iniciar sesión</Boton>
      </div>
    </div>
  );
}

function Contenido({ servidor, alCerrar }: { servidor: ServidorMcp & { id: string }; alCerrar: () => void }) {
  const [acepta, setAcepta] = useState(false);
  const { destino, fallo, preparando, preparar } = usePreparar(servidor.id);
  if (destino) return <PasoDeSitio destino={destino} alCancelar={alCerrar} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-texto">{queHaraElAsistente(servidor.nombre)}</p>
      <p className="text-sm [overflow-wrap:anywhere] text-texto-suave">{`Es tu cuenta: nadie más de la empresa la ve. Dirección del servicio: ${sitioDe(servidor.url)}`}</p>
      <label className="flex cursor-pointer items-start gap-3 rounded-control border border-borde bg-superficie-alta p-3">
        <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} className="mt-0.5 size-5 shrink-0 cursor-pointer accent-accion" />
        <span className="text-sm text-texto">{textoDeConsentimiento(servidor.nombre)}</span>
      </label>
      {fallo ? <Aviso tono="peligro">{fallo}</Aviso> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton variante="primario" tamano="grande" disabled={!acepta} cargando={preparando} onClick={() => void preparar()}>Continuar</Boton>
      </div>
      <p className="text-sm text-texto-suave">En el siguiente paso verás en qué sitio se iniciará sesión.</p>
    </div>
  );
}

/** Conectar en dos pasos: primero qué podrá hacer el asistente y el permiso; después, a qué sitio se va. */
export function HojaConectar({ servidor, alCerrar }: { servidor: ServidorMcp | null; alCerrar: () => void }) {
  const listo = servidor?.id ? { ...servidor, id: servidor.id } : null;
  return (
    <HojaInferior abierto={listo !== null} alCerrar={alCerrar} titulo={listo ? `Conectar ${listo.nombre}` : 'Conectar'}>
      {listo ? <Contenido key={listo.id} servidor={listo} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
