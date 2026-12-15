import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ApunteDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { CampoTextarea } from '../../shared/ui/campo-textarea.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { alternarHecho, archivarApunte, CLAVE_AGENDA, guardarApunte } from './acciones-de-apuntes.ts';
import { verHistorialDeApunte } from './api-apuntes.ts';
import { EnlaceDeApunteCampo } from './enlace-de-apunte.tsx';
import {
  MAXIMO_DE_DETALLE_DE_APUNTE, MAXIMO_DE_ETIQUETA_DE_APUNTE, MAXIMO_DE_TITULO_DE_APUNTE, argumentosDeEdicion, cambioDeDia, formularioDesdeApunte, textoDeEventoDeApunte, validarApunte,
  type ErroresDeApunte, type FormularioDeApunte,
} from './logica-apunte.ts';
import { PasosDeApunte } from './pasos-de-apunte.tsx';
import type { PersonaDeEquipo } from './use-equipo.ts';

type Props = { apunte: ApunteDto; equipo: readonly PersonaDeEquipo[]; puedeEditar: boolean; puedeArchivar: boolean; alCerrar: () => void };

function Historial({ id }: { id: string }) {
  const q = useQuery({ queryKey: [...CLAVE_AGENDA, 'historial', id], queryFn: async () => datosOError(await verHistorialDeApunte(id)).items });
  if (q.isPending) return <p className="text-sm text-texto-suave">Cargando el historial…</p>;
  if (q.isError) return <p className="text-sm text-peligro">No pudimos cargar el historial.</p>;
  return (
    <ul className="flex list-none flex-col gap-1 p-0 text-sm">
      {q.data.map((e) => <li key={e.id} className="text-texto"><span className="break-words">{textoDeEventoDeApunte(e)}</span> <span className="text-texto-suave">· {e.usuarioNombre ?? 'Alguien'} · {formatearFechaHora(e.creadoEn)}</span></li>)}
    </ul>
  );
}

function CamposDeApunte({ f, errores, equipo, apunte, cambiar }: { f: FormularioDeApunte; errores: ErroresDeApunte; equipo: readonly PersonaDeEquipo[]; apunte: ApunteDto; cambiar: (c: Partial<FormularioDeApunte>) => void }) {
  const faltaElActual = apunte.responsableId && !equipo.some((m) => m.id === apunte.responsableId);
  return (
    <>
      <Campo etiqueta="Qué hay que hacer" value={f.titulo} maxLength={MAXIMO_DE_TITULO_DE_APUNTE} error={errores.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} />
      <CampoTextarea etiqueta="Detalle (opcional)" filas={3} value={f.detalle} maxLength={MAXIMO_DE_DETALLE_DE_APUNTE} error={errores.detalle} onChange={(e) => cambiar({ detalle: e.target.value })} />
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoSelect etiqueta="Responsable" value={f.responsableId} onChange={(e) => cambiar({ responsableId: e.target.value })}>
          <option value="">Sin responsable</option>
          {faltaElActual ? <option value={apunte.responsableId!}>{apunte.responsableNombre ?? 'Otra persona'}</option> : null}
          {equipo.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </CampoSelect>
        <Campo etiqueta="Etiqueta (opcional)" value={f.etiqueta} maxLength={MAXIMO_DE_ETIQUETA_DE_APUNTE} error={errores.etiqueta} placeholder="Ej.: compras" onChange={(e) => cambiar({ etiqueta: e.target.value })} />
      </div>
      <Campo etiqueta="Día" type="date" value={f.dia} error={errores.dia} ayuda="Déjalo vacío para que quede sin fecha." onChange={(e) => cambiar({ dia: e.target.value })} />
    </>
  );
}

function Formulario({ apunte, equipo, puedeEditar, puedeArchivar, alCerrar }: Props) {
  const [f, setF] = useState<FormularioDeApunte>(() => formularioDesdeApunte(apunte));
  const [errores, setErrores] = useState<ErroresDeApunte>({});
  const [aviso, setAviso] = useState<string | undefined>();
  const [guardando, setGuardando] = useState(false);
  const [historial, setHistorial] = useState(false);
  const cambiar = (c: Partial<FormularioDeApunte>) => setF((a) => ({ ...a, ...c }));

  async function guardar() {
    const problemas = validarApunte(f);
    setErrores(problemas);
    if (Object.keys(problemas).length > 0) return;
    const cambios = argumentosDeEdicion(apunte, f);
    const dia = cambioDeDia(apunte, f);
    if (!cambios && dia === undefined) return alCerrar();
    setGuardando(true);
    const error = await guardarApunte(cambios, apunte.id, dia);
    setGuardando(false);
    if (error) setAviso(error);
    else alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <fieldset disabled={!puedeEditar} className="flex min-w-0 flex-col gap-4 border-0 p-0">
        <CamposDeApunte f={f} errores={errores} equipo={equipo} apunte={apunte} cambiar={cambiar} />
        <PasosDeApunte pasos={f.pasos} error={errores.pasos} alCambiar={(pasos) => cambiar({ pasos })} />
        <EnlaceDeApunteCampo enlace={f.enlace} alCambiar={(enlace) => cambiar({ enlace })} deshabilitado={!puedeEditar} />
      </fieldset>
      <details onToggle={(e) => setHistorial(e.currentTarget.open)} className="rounded-control border border-borde p-3">
        <summary className="cursor-pointer text-sm font-medium text-texto">Historial</summary>
        <div className="pt-2">{historial ? <Historial id={apunte.id} /> : null}</div>
      </details>
      <p className="text-sm text-texto-suave">Anotado por {apunte.creadoPorNombre ?? 'alguien de la empresa'}. Todos en la empresa ven este apunte.</p>
      {aviso ? <p role="alert" className="text-sm font-medium text-peligro">{aviso}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        {puedeArchivar ? <Boton variante="peligro" onClick={() => void archivarApunte(apunte).then((hecho) => hecho && alCerrar())}>Archivar</Boton> : null}
        {puedeEditar ? <Boton onClick={() => void alternarHecho(apunte).then(alCerrar)}>{apunte.hecho ? 'Volver a abrir' : 'Marcar como hecho'}</Boton> : null}
        <Boton variante="fantasma" onClick={alCerrar}>{puedeEditar ? 'Cancelar' : 'Cerrar'}</Boton>
        {puedeEditar ? <Boton type="submit" variante="primario" cargando={guardando}>Guardar</Boton> : null}
      </div>
    </form>
  );
}

/** Hoja para ver y editar un apunte: título, detalle, responsable, etiqueta, día, pasos, enlace e historial. `apunte` nulo = cerrada. */
export function HojaDeApunte({ apunte, ...resto }: Omit<Props, 'apunte'> & { apunte: ApunteDto | null }) {
  return (
    <HojaInferior abierto={apunte !== null} alCerrar={resto.alCerrar} titulo="Apunte" alta>
      {apunte ? <Formulario key={apunte.id} apunte={apunte} {...resto} /> : null}
    </HojaInferior>
  );
}
