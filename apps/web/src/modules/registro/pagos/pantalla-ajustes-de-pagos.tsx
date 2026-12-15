import { useState } from 'react';
import type { ConfigDePagosDto } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { CampoTextarea } from '../../../shared/ui/campo-textarea.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { cambiarConfigDePagos } from './api.ts';
import {
  ajustesIniciales, argumentosDeAjustes, cambiaElModo, FRASE_DE_CONFIRMACION_DEL_MODO, hayLimitesEnDolares, subeUnLimite, validarAjustes,
  type ErroresDeAjustes, type FormularioDeAjustes,
} from './logica-ajustes.ts';
import { useConfigDePagos, usePermisosDePagos } from './use-pagos.ts';

function Limites({ form, errores, cambiar }: { form: FormularioDeAjustes; errores: ErroresDeAjustes; cambiar: (c: Partial<FormularioDeAjustes>) => void }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-tarjeta border border-borde p-4">
      <legend className="px-1 font-titulo font-semibold">Límites en soles</legend>
      <CampoMonto etiqueta="Máximo por pago" valor={form.maxPorPago} alCambiar={(maxPorPago) => cambiar({ maxPorPago })} error={errores.maxPorPago} ayuda="Un pago por más de esto no se puede aprobar." />
      <CampoMonto etiqueta="Máximo por día" valor={form.maxPorDia} alCambiar={(maxPorDia) => cambiar({ maxPorDia })} error={errores.maxPorDia} ayuda="Lo aprobado, en lote y pagado en un día no pasa de esto." />
      <CampoMonto etiqueta="Segunda aprobación desde" valor={form.segundaDesde} alCambiar={(segundaDesde) => cambiar({ segundaDesde })} error={errores.segundaDesde} ayuda="Desde este monto hacen falta dos personas distintas (salvo en el modo de un solo usuario)." />
    </fieldset>
  );
}

function ModoDeUnSoloUsuario({ form, config, errores, cambiar }: { form: FormularioDeAjustes; config: ConfigDePagosDto; errores: ErroresDeAjustes; cambiar: (c: Partial<FormularioDeAjustes>) => void }) {
  const activando = cambiaElModo(form, config) && form.unSoloUsuario;
  return (
    <fieldset className="flex flex-col gap-3 rounded-tarjeta border border-borde p-4">
      <legend className="px-1 font-titulo font-semibold">Modo de un solo usuario</legend>
      <label className="flex min-h-(--alto-control) items-start gap-3">
        <input type="checkbox" className="mt-1 size-5 accent-accion" checked={form.unSoloUsuario} onChange={(e) => cambiar({ unSoloUsuario: e.target.checked, entiendeElModo: false })} />
        <span>
          <span className="font-medium">Una misma persona programa, aprueba y paga</span>
          <span className="block text-sm text-texto-suave">Úsalo si en tu empresa lo hace todo una sola persona. Los límites por pago y por día siguen valiendo, y cada cosa queda en el historial.</span>
        </span>
      </label>
      {activando ? (
        <div className="flex flex-col gap-1">
          <label className="flex min-h-(--alto-control) items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-accion" checked={form.entiendeElModo} onChange={(e) => cambiar({ entiendeElModo: e.target.checked })} aria-describedby="error-modo" />
            <span className="font-medium">{FRASE_DE_CONFIRMACION_DEL_MODO}</span>
          </label>
          {errores.entiendeElModo ? <p id="error-modo" className="text-sm font-medium text-peligro">{errores.entiendeElModo}</p> : null}
        </div>
      ) : null}
    </fieldset>
  );
}

function Formulario({ config }: { config: ConfigDePagosDto }) {
  const [form, setForm] = useState<FormularioDeAjustes>(() => ajustesIniciales(config));
  const [errores, setErrores] = useState<ErroresDeAjustes>({});
  const [guardando, setGuardando] = useState(false);
  const cambiar = (c: Partial<FormularioDeAjustes>) => setForm((f) => ({ ...f, ...c }));

  async function guardar() {
    const e = validarAjustes(form, config);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setGuardando(true);
    // Crítica: el servidor pide confirmar y deja el cambio en el historial con su motivo.
    const hecho = await aplicarAccion(cambiarConfigDePagos(argumentosDeAjustes(form, config)));
    setGuardando(false);
    if (hecho) notificar('Ajustes de pagos guardados.', 'exito');
  }

  return (
    <form noValidate className="flex max-w-2xl flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <Limites form={form} errores={errores} cambiar={cambiar} />
      <Campo etiqueta="Horarios de pago" maxLength={200} value={form.horarios} onChange={(e) => cambiar({ horarios: e.target.value })} error={errores.horarios} ayuda="Texto libre, por ejemplo: martes y viernes a las 11 a. m." />
      <ModoDeUnSoloUsuario form={form} config={config} errores={errores} cambiar={cambiar} />
      {subeUnLimite(form, config) ? <p role="status" className="rounded-control border border-aviso/40 bg-aviso/10 px-3 py-2 text-sm text-texto">Estás subiendo un límite: se suelta un freno. Queda en el historial con tu motivo.</p> : null}
      <CampoTextarea etiqueta="Motivo del cambio" filas={2} maxLength={300} value={form.motivo} onChange={(e) => cambiar({ motivo: e.target.value })} error={errores.motivo} ayuda="Siempre se pide: queda en el historial junto con quién lo cambió." />
      {errores.general ? <p role="alert" className="text-sm font-medium text-peligro">{errores.general}</p> : null}
      {hayLimitesEnDolares(config) ? <p className="text-sm text-texto-suave">Los límites en dólares existen, pero todo pago se programa en soles por ahora; no se cambian aquí.</p> : null}
      <div className="flex justify-end"><Boton type="submit" variante="primario" cargando={guardando}>Guardar cambios</Boton></div>
    </form>
  );
}

/** Ajustes de pagos: límites, horarios y modo de un solo usuario. Solo para quien configura los pagos. */
export function PantallaAjustesDePagos() {
  const permisos = usePermisosDePagos();
  const config = useConfigDePagos();
  if (!permisos.configurar) return <EstadoVacio titulo="Sin permiso para los ajustes de pagos" descripcion="Solo quien configura los pagos puede cambiar los límites y el modo de un solo usuario." icono="caja" />;
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo="Ajustes de pagos" />
      {config.isPending ? <div aria-busy="true" aria-label="Cargando ajustes"><Esqueleto className="h-40" /></div> : null}
      {config.isError ? <EstadoVacio titulo="No pudimos cargar los ajustes" descripcion={config.error.message} icono="caja" accion={<Boton onClick={() => void config.refetch()}>Reintentar</Boton>} /> : null}
      {/* `key` por fecha de cambio: al guardar, el formulario vuelve a partir de lo que quedó. */}
      {config.data ? <Formulario key={config.data.actualizadoEn ?? 'inicial'} config={config.data} /> : null}
    </div>
  );
}
