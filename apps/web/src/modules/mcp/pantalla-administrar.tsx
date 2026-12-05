import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Respuesta } from '@capaz/shared';
import { CLAVE_MCP, useServidoresMcp } from '../../core/externo/servidores.ts';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { activarServidor, editarServidor } from './api.ts';
import { FormularioDeAlta } from './formulario-de-alta.tsx';
import { InterruptorDeEmpresa } from './interruptor-de-empresa.tsx';
import { mensajeDeFalloDeConexion } from './logica.ts';
import { Cargando, FalloDeCarga, SiEstaDisponible } from './marco.tsx';
import { SoloAdministradores } from './solo-administradores.tsx';
import { TarjetaDePlataforma } from './tarjeta-de-plataforma.tsx';
import { useEmpresaApagada } from './use-estado.ts';

function useCambios() {
  const cliente = useQueryClient();
  const [ocupado, setOcupado] = useState(false);
  async function hacer(llamada: () => Promise<Respuesta<unknown>>, bien: string) {
    setOcupado(true);
    const r = await llamada();
    await cliente.invalidateQueries({ queryKey: CLAVE_MCP });
    setOcupado(false);
    if (r.ok) notificar(bien, 'exito');
    else if ('error' in r) notificar(mensajeDeFalloDeConexion(r.error.codigo, r.error.mensaje), 'error');
  }
  return { ocupado, hacer };
}

function Plataformas() {
  const servidores = useServidoresMcp();
  const { ocupado, hacer } = useCambios();
  if (servidores.isPending) return <Cargando etiqueta="Cargando plataformas" />;
  if (servidores.isError) return <FalloDeCarga titulo="No pudimos cargar las plataformas" mensaje={servidores.error.message} alReintentar={() => void servidores.refetch()} />;
  return (
    <section aria-labelledby="plataformas" className="flex flex-col gap-3">
      <h2 id="plataformas" className="font-titulo text-base font-semibold text-texto">Plataformas</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {servidores.data.map((s) => (
          <TarjetaDePlataforma
            key={s.id ?? s.catalogo}
            servidor={s}
            ocupado={ocupado}
            alActivar={(catalogo) => void hacer(() => activarServidor(catalogo), `${s.nombre} quedó activada.`)}
            alCambiar={(cambio) => void hacer(() => editarServidor(cambio), 'Cambio guardado.')}
          />
        ))}
      </div>
    </section>
  );
}

function Alta() {
  if (useEmpresaApagada()) return <p className="text-sm text-texto-suave">Para agregar otra plataforma, primero enciende las conexiones arriba.</p>;
  return <FormularioDeAlta />;
}

/** `/m/mcp/administrar`: el interruptor de la empresa, las plataformas y agregar otras. Solo propietario o administrador. */
export function PantallaAdministrar() {
  return (
    <SoloAdministradores>
      <div className="flex flex-col gap-4">
        <EncabezadoDePagina titulo="Administrar conexiones" />
        <SiEstaDisponible>
          <p className="text-texto-suave">Aquí decides qué plataformas puede usar tu empresa. Cada persona conecta después su propia cuenta en «Mis conexiones».</p>
          <InterruptorDeEmpresa />
          <Plataformas />
          <Alta />
        </SiEstaDisponible>
      </div>
    </SoloAdministradores>
  );
}
