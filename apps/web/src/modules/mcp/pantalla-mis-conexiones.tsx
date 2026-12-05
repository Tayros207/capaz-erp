import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { CuentaMcp, ServidorMcp } from '@capaz/shared';
import { CLAVE_MCP, useServidoresMcp } from '../../core/externo/servidores.ts';
import { datosOError } from '../../shared/api/consultas.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { confirmar } from '../../shared/ui/confirmar.ts';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { CLAVE_CUENTAS, listarCuentas, quitarCuenta } from './api.ts';
import { HojaConectar } from './hoja-conectar.tsx';
import { NOTA_AL_QUITAR, puedeAdministrar, puedeQuitar } from './logica.ts';
import { Aviso, Cargando, FalloDeCarga, TodaviaNoDisponible } from './marco.tsx';
import { TarjetaDeConexion } from './tarjeta-de-conexion.tsx';
import { useEmpresaApagada, useEstadoDelServidor } from './use-estado.ts';

function useQuitar() {
  const cliente = useQueryClient();
  return async (s: ServidorMcp) => {
    if (!s.id) return;
    const si = await confirmar(`Quitar mi cuenta de ${s.nombre}`, NOTA_AL_QUITAR, { textoConfirmar: 'Quitar mi cuenta', peligroso: true });
    if (!si) return;
    const r = await quitarCuenta(s.id);
    void cliente.invalidateQueries({ queryKey: CLAVE_MCP });
    if (r.ok) notificar('Cuenta quitada de Capaz.', 'exito');
    else if ('error' in r) notificar(r.error.mensaje, 'error');
  };
}

type PropsDeLista = { servidores: ServidorMcp[]; cuentas: readonly CuentaMcp[]; enPausa: boolean; alConectar: (s: ServidorMcp) => void };

function Lista({ servidores, cuentas, enPausa, alConectar }: PropsDeLista) {
  const administra = puedeAdministrar(useYo());
  const quitar = useQuitar();
  if (servidores.length === 0) {
    return <EstadoVacio titulo="Todavía no hay servicios para conectar" descripcion="Cuando tu empresa active Notion u otra plataforma, aparecerá aquí." icono="carpeta" accion={administra ? <Link to="/m/mcp/administrar" className="font-semibold text-accion underline underline-offset-2">Ir a Administrar</Link> : undefined} />;
  }
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {servidores.map((s) => (
        <TarjetaDeConexion key={s.id ?? s.catalogo} servidor={s} cuenta={cuentas.find((c) => c.servidorId === s.id)} administra={administra} enPausa={enPausa} alConectar={() => alConectar(s)} alQuitar={() => void quitar(s)} />
      ))}
    </div>
  );
}

function useMisConexiones() {
  const servidores = useServidoresMcp();
  const cuentas = useQuery({ queryKey: CLAVE_CUENTAS, queryFn: async () => datosOError(await listarCuentas()).items });
  return { servidores, cuentas: cuentas.data ?? [] };
}

/** Apagado en el servidor: no se ofrece conectar. Quien ya tenía una cuenta guardada la puede quitar. */
function SinServicio() {
  const { servidores, cuentas } = useMisConexiones();
  const mias = (servidores.data ?? []).filter(puedeQuitar);
  return (
    <>
      <TodaviaNoDisponible />
      {mias.length > 0 ? (
        <>
          <Lista servidores={mias} cuentas={cuentas} enPausa alConectar={() => {}} />
          <p className="text-sm text-texto-suave">{NOTA_AL_QUITAR}</p>
        </>
      ) : null}
    </>
  );
}

function ConServicio() {
  const { servidores, cuentas } = useMisConexiones();
  const empresaApagada = useEmpresaApagada();
  const [elegido, setElegido] = useState<ServidorMcp | null>(null);
  return (
    <>
      <p className="text-texto-suave">Conecta tu cuenta y pídele al asistente que busque ahí por ti. Todo cambio en la otra plataforma lo apruebas tú.</p>
      {empresaApagada ? <Aviso>Tu empresa apagó las conexiones con servicios externos. Un administrador puede volver a encenderlas en «Administrar».</Aviso> : null}
      {servidores.isPending ? <Cargando etiqueta="Cargando conexiones" /> : null}
      {servidores.isError ? <FalloDeCarga titulo="No pudimos cargar las conexiones" mensaje={servidores.error.message} alReintentar={() => void servidores.refetch()} /> : null}
      {servidores.data ? <Lista servidores={servidores.data} cuentas={cuentas} enPausa={empresaApagada} alConectar={setElegido} /> : null}
      <p className="text-sm text-texto-suave">{NOTA_AL_QUITAR}</p>
      <HojaConectar servidor={elegido} alCerrar={() => setElegido(null)} />
    </>
  );
}

/** `/m/mcp`: conectar o quitar MI cuenta en cada plataforma. */
export function PantallaMisConexiones() {
  const servidor = useEstadoDelServidor();
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo="Mis conexiones" />
      {servidor === 'comprobando' ? <Cargando etiqueta="Comprobando las conexiones" /> : servidor === 'apagado' ? <SinServicio /> : <ConServicio />}
    </div>
  );
}
